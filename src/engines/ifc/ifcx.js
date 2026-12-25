// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * IFC5 files (IFCX) read with IFClite's IFCX reader and written as an IFC 4.3 file, so that a model in IFCX becomes an ordinary model
 * dataset: tables, 3D, checks and the Python tools all work on the IFC file, and the IFCX original is kept beside it.
 *
 * The reader (@ifc-lite/ifcx, MPL-2.0) is made a classic script by tools/wrap_assets.py (F557 a) and is a component on demand from the
 * app's own address on GitHub Pages, fetched after consent and checked against the SHA-256 vendor/manifest.js records for it; it is not
 * in the release ZIP (F562 b). It runs in a Blob worker of its own, started for one reading and stopped after it.
 *
 * What the IFC file gets, on IFC's own places: the project, the spatial structure (sites, buildings, storeys and spaces, other spatial
 * classes as the nearest of these with the class as ObjectType), the elements with their class (a class this writer does not know
 * becomes IfcBuildingElementProxy with the class as ObjectType), their triangles as IfcTriangulatedFaceSet with their colour, the
 * properties as property sets (IFCX's flat bsi::ifc::prop properties as the class's Pset_…Common), the quantities as element
 * quantities, materials, classifications given as {code, uri} and the georeferencing (IfcProjectedCRS and IfcMapConversion, with
 * TrueNorth reckoned there, P-1508). What engines/ifcx-parts reads beside the reader: the types, as the class's type object with IfcRelDefinesByType, and the openings, as
 * IfcOpeningElement with IfcRelVoidsElement and IfcRelFillsElement. An IFCX mesh has its holes already, so an opening's shape is a
 * `Reference` representation, which IFC leaves out of the element's body. A grid becomes an IfcGrid with its axes, straight or
 * circular; IFCX does not say which are U and which V, so those that run as the first are U and the others V. What engines/ifcx-more reads
 * goes to IFC's own attributes: LongName, PredefinedType, Tag, the layers of a material, and the groups, systems and zones with their members, and what doors, windows, piles and spatial parts have of their own; a room's boundaries become IfcRelSpaceBoundary, and the ports under an installation's part IfcDistributionPort with their connections. Point clouds become a LAS file of their own. The IFCX header's author is never copied.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;

  /**
   * IFClite's parse result as an IFC 4.3 STEP text. Runs in the worker; a named function without outer references.
   * @param {any} r IFClite's IfcxParseResult @param {{name: string, created: string, reader: string, project?: string}} info
   * @returns {{text: string, facts: any, paths: Record<string, string>}} `paths`: the IFCX path each GlobalId was made from
   */
  function dataspatiumIfcxStep(r, info) {
    'use strict';
    var lines = [];
    var next = 1;
    var A = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_$';
    function add(text) { var id = next++; lines.push('#' + id + '=' + text + ';'); return '#' + id; }
    function str(s) {
      if (s === undefined || s === null || s === '') return '$';
      var out = '';
      s = String(s);
      // A text with a character outside the first plane (an emoji) goes in \X4\: IfcOpenShell reads its surrogate pair in \X2\ as nothing.
      var four = /[\u{10000}-\u{10FFFF}]/u.test(s);
      for (var i = 0; i < s.length; i++) {
        var c = s.charCodeAt(i);
        if (c === 39) out += "''";
        else if (c === 92) out += '\\\\';
        else if (c >= 32 && c < 127) out += s[i];
        else {
          var hex = '';
          while (i < s.length && (s.charCodeAt(i) < 32 || s.charCodeAt(i) >= 127)) { var code = four ? s.codePointAt(i) : s.charCodeAt(i); hex += ('0000000' + code.toString(16).toUpperCase()).slice(four ? -8 : -4); i += code > 0xFFFF ? 2 : 1; }
          i--;
          out += (four ? '\\X4\\' : '\\X2\\') + hex + '\\X0\\';
        }
      }
      return "'" + out + "'";
    }
    function num(v) {
      var n = Math.round(Number(v) * 1e6) / 1e6;
      if (!isFinite(n) || n === 0) return '0.';
      var s = String(n);
      if (s.indexOf('e') >= 0) { var p = n.toExponential().split('e'); s = (p[0].indexOf('.') >= 0 ? p[0] : p[0] + '.') + 'E' + p[1]; }
      else if (s.indexOf('.') < 0) s += '.';
      return s;
    }
    function list(items) { return '(' + items.join(',') + ')'; }
    /** 128 bits from a text, for a GlobalId that is the same each time the same file is read. */
    function hash128(text) {
      var h = [0x811c9dc5, 0x01000193, 0x9e3779b9, 0x85ebca6b];
      for (var i = 0; i < text.length; i++) {
        var c = text.charCodeAt(i);
        for (var k = 0; k < 4; k++) { h[k] ^= c + k * 131; h[k] = Math.imul(h[k], 16777619 + k * 2); h[k] ^= h[k] >>> 13; }
      }
      for (var j = 0; j < 4; j++) { h[j] = Math.imul(h[j] ^ (h[j] >>> 16), 0x45d9f3b); h[j] ^= h[j] >>> 16; }
      return h.map(function (x) { return ('0000000' + (x >>> 0).toString(16)).slice(-8); }).join('');
    }
    /** IFC's 22-character GlobalId from 32 hex digits: 2 bits, then 21 groups of 6 bits. */
    function guidOf(hex) {
      var bits = '';
      for (var i = 0; i < 32; i++) bits += ('000' + parseInt(hex[i], 16).toString(2)).slice(-4);
      var out = A[parseInt(bits.slice(0, 2), 2)];
      for (var j = 2; j < 128; j += 6) out += A[parseInt(bits.slice(j, j + 6), 2)];
      return out;
    }
    var used = Object.create(null); var paths = Object.create(null);
    function guid(seed) {
      var m = /^([0-9a-f]{8})-?([0-9a-f]{4})-?([0-9a-f]{4})-?([0-9a-f]{4})-?([0-9a-f]{12})$/i.exec(String(seed || ''));
      var g = guidOf(m ? (m[1] + m[2] + m[3] + m[4] + m[5]).toLowerCase() : hash128(info.name + '\n' + seed));
      while (used[g]) g = guidOf(hash128(g));
      used[g] = true;
      if (r.pathToId && r.pathToId.has(seed)) paths[g] = seed;
      return str(g);
    }

    var e = r.entities;
    // What engines/ifcx-more read: what a node says itself of IFC's further attributes, and the groups.
    var more = r.more || { of: new Map(), groups: [], allows: function () { return false; } };
    var moreOf = function (path) { return more.of.get(path) || { groups: [] }; };
    /** A PredefinedType as IFC 4.3 has it for the class, marked as used; else `none`. */
    function kindOf(m, cls, used, none) { if (!more.allows(cls, m.PredefinedType)) return none; used.PredefinedType = 1; return '.' + m.PredefinedType + '.'; }
    function textOf(m, name, used) { if (typeof m[name] !== 'string') return '$'; used[name] = 1; return str(m[name]); }
    /** An attribute's value as STEP by its kind (engines/ifcx-more `fields`); null when IFC would not take it. */
    function fieldOf(x, v) {
      switch (x[1]) {
        case 'P': return typeof v === 'number' && isFinite(v) && v >= 1e-6 ? num(v) : null;
        case 'L': return typeof v === 'number' && isFinite(v) ? num(v) : null;
        case 'T': return typeof v === 'string' ? str(v) : null;
        case 'B': return typeof v === 'boolean' ? (v ? '.T.' : '.F.') : null;
        case 'E': return typeof v === 'string' && v && (' ' + x[2] + ' ').indexOf(' ' + v + ' ') >= 0 ? '.' + v + '.' : null;
        // Degrees, minutes, seconds and perhaps millionths of one, all with the same sign.
        case 'A': return Array.isArray(v) && (v.length === 3 || v.length === 4) && v.every(function (n, i) { return Number.isInteger(n) && Math.abs(n) < [360, 60, 60, 1e6][i]; }) && !(v.some(function (n) { return n < 0; }) && v.some(function (n) { return n > 0; })) ? '(' + v.join(',') + ')' : null;
        default: return null;
      }
    }
    /** The last attributes of a class: `defaults`, with what the node says itself where the class has it. */
    function filled(defaults, cls, m, kindCls, used) {
      var fields = (more.fields && more.fields[cls]) || [];
      return defaults.map(function (none, i) {
        var x = fields[i]; if (!x) return none;
        if (x[1] === 'K') return kindOf(m, kindCls, used, none);
        var v = fieldOf(x, m[x[0]]); if (v === null) return none;
        used[x[0]] = 1; return v;
      }).join(',');
    }
    var classOf = function (id) { return String(e.getTypeName(id) || ''); };
    var SPATIAL = { IfcSite: 14, IfcBuilding: 12, IfcBuildingStorey: 10, IfcSpace: 11 };
    var SPATIAL_TAIL = { IfcSite: ['$', '$', '$', '$', '$'], IfcBuilding: ['$', '$', '$'], IfcBuildingStorey: ['$'], IfcSpace: ['.NOTDEFINED.', '$'] };
    var SPATIAL_LIKE = /^Ifc(Facility|FacilityPart|Bridge|BridgePart|Road|RoadPart|Railway|RailwayPart|MarineFacility|MarinePart|BuildingStorey|Building|Site|Space|SpatialZone|ExternalSpatialElement)$/;
    // Classes written as themselves, by the number of attributes after Tag in IFC 4.3 (PredefinedType first): the rest become proxies.
    var NINE = ('IfcWall IfcSlab IfcRoof IfcBeam IfcColumn IfcMember IfcPlate IfcCovering IfcFooting IfcRailing IfcRamp IfcRampFlight IfcStair ' +
      'IfcCurtainWall IfcChimney IfcShadingDevice IfcFurniture IfcBuildingElementProxy IfcPipeSegment IfcPipeFitting IfcDuctSegment ' +
      'IfcDuctFitting IfcAirTerminal IfcLightFixture IfcSanitaryTerminal IfcCableSegment IfcGeographicElement IfcTransportElement').split(' ');
    var EXTRA = { IfcDoor: ['$', '$', '.NOTDEFINED.', '.NOTDEFINED.', '$'], IfcWindow: ['$', '$', '.NOTDEFINED.', '.NOTDEFINED.', '$'], IfcStairFlight: ['$', '$', '$', '$', '.NOTDEFINED.'], IfcPile: ['.NOTDEFINED.', '$'] };
    var SKIP = /^(IfcProject|IfcMaterial.*|.*Type|.*Style|IfcOpeningElement|IfcVoidingFeature|IfcGrid|IfcGridAxis|IfcAnnotation|IfcPointCloud.*)$/;
    var facts = { entities: r.entityCount || e.count, elements: 0, proxies: 0, spatial: 0, meshes: 0, triangles: 0, skipped: {}, properties: 0, quantities: 0, materials: 0, classifications: 0, types: 0, openings: 0, grids: 0, groups: 0, georeferenced: false };

    // The frame: units, contexts and the project.
    var origin = add('IFCCARTESIANPOINT((0.,0.,0.))');
    var metre = add('IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.)');
    var second = add('IFCSIUNIT(*,.TIMEUNIT.,$,.SECOND.)');
    var speed = add('IFCDERIVEDUNIT(' + list([add('IFCDERIVEDUNITELEMENT(' + metre + ',1)'), add('IFCDERIVEDUNITELEMENT(' + second + ',-1)')]) + ',.LINEARVELOCITYUNIT.,$,$)');
    var units = add('IFCUNITASSIGNMENT(' + list([metre, second, speed, add('IFCSIUNIT(*,.AREAUNIT.,$,.SQUARE_METRE.)'), add('IFCSIUNIT(*,.VOLUMEUNIT.,$,.CUBIC_METRE.)'),
      add('IFCSIUNIT(*,.PLANEANGLEUNIT.,$,.RADIAN.)'), add('IFCSIUNIT(*,.MASSUNIT.,.KILO.,.GRAM.)')]) + ')');
    // True north beside the map position, which gives the map's (F662 a, P-1508): degrees clockwise from +Y, from the main thread; none when it cannot be said.
    var north = typeof info.trueNorth === 'number' && isFinite(info.trueNorth) ? info.trueNorth * Math.PI / 180 : null;
    var context = add("IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05," + add('IFCAXIS2PLACEMENT3D(' + origin + ',$,$)') + ',' + (north === null ? '$' : add('IFCDIRECTION((' + num(Math.sin(north)) + ',' + num(Math.cos(north)) + '))')) + ')');
    var body = add("IFCGEOMETRICREPRESENTATIONSUBCONTEXT('Body','Model',*,*,*,*," + context + ',$,.MODEL_VIEW.,$)');
    var foot = null; var footprint = function () { return (foot = foot || add("IFCGEOMETRICREPRESENTATIONSUBCONTEXT('FootPrint','Model',*,*,*,*," + context + ',$,.PLAN_VIEW.,$)')); };
    var h = r.spatialHierarchy || {};
    var root = h.project || null;
    var projectId = root ? root.expressId : null;
    var project = add('IFCPROJECT(' + guid(projectId !== null ? e.getGlobalId(projectId) : 'project') + ',$,' + str((projectId !== null && e.getName(projectId)) || info.project || info.name) + ',$,$,' + (projectId !== null ? textOf(moreOf(e.getGlobalId(projectId)), 'LongName', {}) : '$') + ',$,(' + context + '),' + units + ')');
    if (r.georeferencing && r.georeferencing.IfcMapConversion) {
      var g = r.georeferencing;
      var crs = add('IFCPROJECTEDCRS(' + str(g.IfcProjectedCRS && g.IfcProjectedCRS.Name) + ',$,$,$,$,$,' + metre + ')');
      var mc = g.IfcMapConversion;
      add('IFCMAPCONVERSION(' + context + ',' + crs + ',' + num(mc.Eastings) + ',' + num(mc.Northings) + ',' + num(mc.OrthogonalHeight) + ',' + num(mc.XAxisAbscissa === undefined ? 1 : mc.XAxisAbscissa) + ',' + num(mc.XAxisOrdinate || 0) + ',' + (mc.Scale ? num(mc.Scale) : '$') + ')');
      facts.georeferenced = true;
    }
    function placement(rel) { return add('IFCLOCALPLACEMENT(' + (rel || '$') + ',' + add('IFCAXIS2PLACEMENT3D(' + add('IFCCARTESIANPOINT((0.,0.,0.))') + ',$,$)') + ')'); }

    // Triangles per entity, in IFC's frame (Z up; IFClite gives Y up), and one surface style per colour.
    var meshesOf = new Map();
    (r.meshes || []).forEach(function (m) { if (!meshesOf.has(m.expressId)) meshesOf.set(m.expressId, []); meshesOf.get(m.expressId).push(m); });
    var styles = Object.create(null);
    function styleOf(c) {
      var key = c.map(function (v) { return Math.round(v * 1000); }).join(',');
      if (!styles[key]) {
        var rgb = add('IFCCOLOURRGB($,' + num(c[0]) + ',' + num(c[1]) + ',' + num(c[2]) + ')');
        styles[key] = add('IFCSURFACESTYLE($,.BOTH.,(' + add('IFCSURFACESTYLESHADING(' + rgb + ',' + num(1 - (c[3] === undefined ? 1 : c[3])) + ')') + '))');
      }
      return styles[key];
    }
    function shapeOf(id) {
      var list3 = meshesOf.get(id);
      if (!list3 || !list3.length) return '$';
      var items = [];
      list3.forEach(function (m) {
        var p = m.positions; var ix = m.indices;
        if (!p || !ix || !ix.length) return;
        var pts = [];
        for (var i = 0; i < p.length; i += 3) pts.push('(' + num(p[i]) + ',' + num(-p[i + 2]) + ',' + num(p[i + 1]) + ')');
        var tri = [];
        for (var t = 0; t + 2 < ix.length; t += 3) tri.push('(' + (ix[t] + 1) + ',' + (ix[t + 1] + 1) + ',' + (ix[t + 2] + 1) + ')');
        var set = add('IFCTRIANGULATEDFACESET(' + add('IFCCARTESIANPOINTLIST3D(' + list(pts) + ',$)') + ',$,$,' + list(tri) + ',$)');
        if (m.color) add('IFCSTYLEDITEM(' + set + ',(' + styleOf(m.color) + '),$)');
        items.push(set);
        facts.meshes++; facts.triangles += tri.length;
      });
      if (!items.length) return '$';
      return add('IFCPRODUCTDEFINITIONSHAPE($,$,(' + add("IFCSHAPEREPRESENTATION(" + body + ",'Body','Tessellation'," + list(items) + ')') + '))');
    }

    // The spatial structure, from IFClite's hierarchy: each node aggregated under its parent, and its elements contained in it.
    var written = new Map();
    var containerOf = new Map();
    var relN = 0;
    function rel(kind) { relN++; return guid(info.name + ':' + kind + ':' + relN); }
    function spatialClass(cls, parentCls) {
      if (SPATIAL[cls]) return cls;
      if (!parentCls || parentCls === 'IfcProject') return 'IfcSite';
      if (parentCls === 'IfcSite') return 'IfcBuilding';
      if (parentCls === 'IfcBuilding') return 'IfcBuildingStorey';
      return 'IfcSpace';
    }
    function writeSpatial(node, parentRef, parentCls, parentPlacement) {
      var kids = [];
      (node.children || []).forEach(function (child) {
        var orig = classOf(child.expressId);
        var cls = spatialClass(orig, parentCls === null ? 'IfcProject' : parentCls);
        var place = placement(parentPlacement);
        var m = moreOf(e.getGlobalId(child.expressId)); var used = {};
        var common = guid(e.getGlobalId(child.expressId)) + ',$,' + str(e.getName(child.expressId) || child.name) + ',' + str(e.getDescription && e.getDescription(child.expressId)) + ',' + str(cls !== orig ? orig : (e.getObjectType && e.getObjectType(child.expressId))) + ',' + place + ',' + shapeOf(child.expressId) + ',' + textOf(m, 'LongName', used) + ',.ELEMENT.';
        var tail = ',' + filled(SPATIAL_TAIL[cls], cls === orig ? cls : '', m, orig, used);
        var ref = add(cls.toUpperCase() + '(' + common + tail + ')');
        written.set(child.expressId, { ref: ref, cls: cls, orig: orig, place: place, used: used, keepsType: cls !== orig && m.PredefinedType === 'USERDEFINED' });
        facts.spatial++;
        kids.push(ref);
        (child.elements || []).forEach(function (el) {
          // Named by a boundary of the room alone: it stands where the file hangs it.
          if (cls === 'IfcSpace' && more.onlyBounds && more.onlyBounds(e.getGlobalId(child.expressId), e.getGlobalId(el))) return;
          var was = containerOf.get(el);
          // A space does not hold an element that a storey or other structure around it holds.
          if (!was || (was.cls === 'IfcSpace' && cls !== 'IfcSpace')) containerOf.set(el, { ref: ref, cls: cls, place: place });
        });
        writeSpatial(child, ref, cls, place);
      });
      if (kids.length) add('IFCRELAGGREGATES(' + rel('aggregates') + ',$,$,$,' + parentRef + ',' + list(kids) + ')');
    }
    if (root) writeSpatial(root, project, null, null);

    // What a layer took away (engines/ifcx-parts removedOf).
    var gone = new Set((r.removed || []).map(function (p) { return r.pathToId ? r.pathToId.get(p) : undefined; }));

    // The groups, systems and zones; their members follow when every object is written.
    more.groups.forEach(function (g) {
      var id = r.pathToId ? r.pathToId.get(g.path) : undefined;
      if (id === undefined || written.has(id)) return;
      var m = moreOf(g.path); var used = {}; var long = textOf(m, 'LongName', used); var kind = kindOf(m, g.cls, used, '$');
      var tail = g.cls === 'IfcZone' ? ',' + long : /^IfcBuil/.test(g.cls) ? ',' + kind + ',' + long : /^IfcDistribution/.test(g.cls) ? ',' + long + ',' + kind : '';
      written.set(id, { ref: add(g.cls.toUpperCase() + '(' + guid(g.path) + ',$,' + str(g.name) + ',' + str(g.description) + ',' + str(g.objectType) + tail + ')'), cls: g.cls, orig: g.cls, group: true, used: used });
      facts.groups++;
    });

    // The materials, one of each name, and their layers.
    var materialRefs = Object.create(null);
    function materialOf(name) { if (!materialRefs['m' + name]) materialRefs['m' + name] = add('IFCMATERIAL(' + str(name) + ',$,$)'); return materialRefs['m' + name]; }
    var layerSets = Object.create(null); var layerUsers = new Map();
    /** What a node says of its material's layers, constituents or list, as IFC's set of them: {ref, name (its materials)}; null without. */
    function layersOf(m, used) {
      var t = function (v) { return typeof v === 'string' ? str(v) : '$'; };
      var namesOf = function (all) { return all.filter(function (x, i) { return typeof x === 'string' && x && all.indexOf(x) === i; }).join(', '); };
      var parts = m.MaterialConstituentSet; var whole = parts && typeof parts === 'object' ? parts.MaterialConstituents : null; var k;
      // IFC wants a material in each constituent, and a share between nothing and all.
      if (Array.isArray(whole) && whole.length && whole.every(function (x) { return x && typeof x === 'object' && typeof x.Material === 'string' && x.Material && (x.Fraction === undefined || (typeof x.Fraction === 'number' && x.Fraction >= 0 && x.Fraction <= 1)); })) {
        used.MaterialConstituentSet = 1; k = 'c' + JSON.stringify(parts);
        if (!layerSets[k]) layerSets[k] = add('IFCMATERIALCONSTITUENTSET(' + t(parts.Name) + ',' + t(parts.Description) + ',' + list(whole.map(function (x) { return add('IFCMATERIALCONSTITUENT(' + t(x.Name) + ',' + t(x.Description) + ',' + materialOf(x.Material) + ',' + (x.Fraction === undefined ? '$' : num(x.Fraction)) + ',' + t(x.Category) + ')'); })) + ')');
        return { ref: layerSets[k], name: namesOf(whole.map(function (x) { return x.Material; })) };
      }
      if (Array.isArray(m.Materials) && m.Materials.length && m.Materials.every(function (x) { return typeof x === 'string' && x; })) {
        used.Materials = 1; k = 'm' + JSON.stringify(m.Materials);
        if (!layerSets[k]) layerSets[k] = add('IFCMATERIALLIST(' + list(m.Materials.map(materialOf)) + ')');
        return { ref: layerSets[k], name: namesOf(m.Materials) };
      }
      var items = m.MaterialLayers;
      if (!Array.isArray(items) || !items.length || !items.every(function (x) { return x && typeof x === 'object' && typeof x.LayerThickness === 'number' && isFinite(x.LayerThickness) && x.LayerThickness >= 0; })) return null;
      var usage = /^AXIS[123]$/.test(m.LayerSetDirection) && /^(POSITIVE|NEGATIVE)$/.test(m.DirectionSense) && typeof m.OffsetFromReferenceLine === 'number' && isFinite(m.OffsetFromReferenceLine);
      ['MaterialLayers', 'LayerSetName'].concat(usage ? ['LayerSetDirection', 'DirectionSense', 'OffsetFromReferenceLine', 'ReferenceExtent'] : []).forEach(function (n) { used[n] = 1; });
      var key = JSON.stringify([items, m.LayerSetName]);
      if (!layerSets[key]) {
        layerSets[key] = add('IFCMATERIALLAYERSET(' + list(items.map(function (x) {
          return add('IFCMATERIALLAYER(' + (typeof x.Material === 'string' && x.Material ? materialOf(x.Material) : '$') + ',' + num(x.LayerThickness) + ',' + (x.IsVentilated === true ? '.T.' : x.IsVentilated === false ? '.F.' : '$') + ',' + t(x.Name) + ',' + t(x.Description) + ',' + t(x.Category) + ',' + (Number.isInteger(x.Priority) && x.Priority >= 0 && x.Priority <= 100 ? x.Priority : '$') + ')');
        })) + ',' + t(m.LayerSetName) + ',$)');
      }
      var ref = layerSets[key];
      if (usage) {
        key = JSON.stringify([key, m.LayerSetDirection, m.DirectionSense, m.OffsetFromReferenceLine, m.ReferenceExtent]);
        if (!layerSets[key]) layerSets[key] = add('IFCMATERIALLAYERSETUSAGE(' + ref + ',.' + m.LayerSetDirection + '.,.' + m.DirectionSense + '.,' + num(m.OffsetFromReferenceLine) + ',' + (typeof m.ReferenceExtent === 'number' && m.ReferenceExtent > 0 ? num(m.ReferenceExtent) : '$') + ')');
        ref = layerSets[key];
      }
      return { ref: ref, name: namesOf(items.map(function (x) { return x.Material; })) };
    }
    function layered(ref, layers) { if (!layerUsers.has(layers.ref)) layerUsers.set(layers.ref, []); layerUsers.get(layers.ref).push(ref); }

    var portAt = Object.create(null); (more.ports || []).forEach(function (p) { portAt[p.path] = 1; });
    // The elements: every entity that is not the project, spatial, a type, a material or a style.
    var byContainer = new Map();
    var fallback = null;
    for (var i = 0; i < e.count; i++) {
      var id = e.expressId[i];
      if (id === projectId || written.has(id) || gone.has(id)) continue;
      var orig = classOf(id);
      if (SKIP.test(orig) || portAt[e.getGlobalId(id)] || /^IfcRelSpaceBoundary/.test(orig) || SPATIAL_LIKE.test(orig)) { facts.skipped[orig] = (facts.skipped[orig] || 0) + 1; continue; }
      if (!meshesOf.has(id) && !containerOf.has(id)) { facts.skipped[orig] = (facts.skipped[orig] || 0) + 1; continue; }
      var known = NINE.indexOf(orig) >= 0 || EXTRA[orig];
      var cls = known ? orig : 'IfcBuildingElementProxy';
      if (!known) facts.proxies++;
      var holder = containerOf.get(id);
      if (!holder) {
        if (!fallback) {
          var fp = placement(null);
          fallback = { ref: add('IFCSITE(' + guid(info.name + ':site') + ",$,'Site',$,$," + fp + ',$,$,.ELEMENT.,$,$,$,$,$)'), cls: 'IfcSite', place: fp };
          add('IFCRELAGGREGATES(' + rel('aggregates') + ',$,$,$,' + project + ',(' + fallback.ref + '))');
          facts.spatial++;
        }
        holder = fallback;
      }
      var objectType = known ? (e.getObjectType && e.getObjectType(id)) : orig;
      var m = moreOf(e.getGlobalId(id)); var used = {};
      var tail = EXTRA[cls] ? filled(EXTRA[cls], cls, m, orig, used) : known ? kindOf(m, orig, used, '.NOTDEFINED.') : '.USERDEFINED.';
      var own = placement(holder.place);
      var args = guid(e.getGlobalId(id)) + ',$,' + str(e.getName(id)) + ',' + str(e.getDescription && e.getDescription(id)) + ',' + str(objectType) + ',' + own + ',' + shapeOf(id) + ',' + textOf(m, 'Tag', used);
      var ref2 = add(cls.toUpperCase() + '(' + args + ',' + tail + ')');
      var layers = layersOf(m, used);
      if (layers) layered(ref2, layers);
      written.set(id, { ref: ref2, cls: cls, orig: orig, place: own, element: true, used: used, layers: layers, keepsType: !known && m.PredefinedType === 'USERDEFINED' });
      facts.elements++;
      if (!byContainer.has(holder.ref)) byContainer.set(holder.ref, []);
      byContainer.get(holder.ref).push(ref2);
    }
    byContainer.forEach(function (items, holderRef) { add('IFCRELCONTAINEDINSPATIALSTRUCTURE(' + rel('contained') + ',$,$,$,' + list(items) + ',' + holderRef + ')'); });

    // The openings, each voiding its element and filled by its door or window, and the types with their occurrences.
    var parts = r.parts || { types: [], openings: [], grids: [] };
    var idOf = function (path) { return path && r.pathToId ? r.pathToId.get(path) : undefined; };
    var taken = function (path) { var id = idOf(path); var c = id === undefined ? '' : classOf(id); if (facts.skipped[c] && !(--facts.skipped[c])) delete facts.skipped[c]; };
    parts.openings.forEach(function (o) {
      var host = written.get(idOf(o.host));
      if (!host || !host.element) return;
      var shape = '$';
      if (o.triangles.length) {
        var set = add('IFCTRIANGULATEDFACESET(' + add('IFCCARTESIANPOINTLIST3D(' + list(o.points.map(function (p) { return list(p.map(num)); })) + ',$)') + ',$,$,' + list(o.triangles.map(function (x) { return '(' + (x[0] + 1) + ',' + (x[1] + 1) + ',' + (x[2] + 1) + ')'; })) + ',$)');
        shape = add('IFCPRODUCTDEFINITIONSHAPE($,$,(' + add("IFCSHAPEREPRESENTATION(" + body + ",'Reference','Tessellation',(" + set + '))') + '))');
      }
      var ref = add('IFCOPENINGELEMENT(' + guid(o.path) + ',$,' + str(o.name) + ',$,$,' + placement(host.place) + ',' + shape + ',$,.OPENING.)');
      add('IFCRELVOIDSELEMENT(' + rel('voids') + ',$,$,$,' + host.ref + ',' + ref + ')');
      var filling = written.get(idOf(o.filling));
      // IFC lets an element fill one opening.
      if (filling && filling.element && !filling.fills) { filling.fills = true; add('IFCRELFILLSELEMENT(' + rel('fills') + ',$,$,$,' + ref + ',' + filling.ref + ')'); }
      facts.openings++;
      taken(o.path);
    });
    // The boundaries of the rooms, each between a room and an element.
    (more.bounds || []).forEach(function (b) {
      var id = idOf(b.path); var room = written.get(idOf(b.room)); var part = written.get(idOf(b.element));
      if (id === undefined || gone.has(id) || !room || room.cls !== 'IfcSpace' || !part || !part.element) return;
      var m = moreOf(b.path); var one = function (v, words) { return typeof v === 'string' && v && (' ' + words + ' ').indexOf(' ' + v + ' ') >= 0 ? '.' + v + '.' : '.NOTDEFINED.'; };
      add(b.cls.toUpperCase() + '(' + guid(b.path) + ',$,' + str(b.name) + ',' + str(b.description) + ',' + room.ref + ',' + part.ref + ',$,' + one(m.PhysicalOrVirtualBoundary, 'PHYSICAL VIRTUAL') + ',' + one(m.InternalOrExternalBoundary, 'EXTERNAL EXTERNAL_EARTH EXTERNAL_FIRE EXTERNAL_WATER INTERNAL') + (/1st/.test(b.cls) ? ',$' : /2nd/.test(b.cls) ? ',$,$' : '') + ')');
      taken(b.path);
    });
    // The ports, each nested in its element, and their connections, each pair once.
    var nested = new Map(); var joined = Object.create(null);
    (more.ports || []).forEach(function (p) {
      var id = idOf(p.path); var host = written.get(idOf(p.owner));
      if (id === undefined || gone.has(id) || !host || !host.element) return;
      var m = moreOf(p.path); var used = {}; var w = p.world; var kind = '$'; var system = '$';
      var way = function (r) { var l = Math.hypot(r[0], r[1], r[2]); return l > 1e-9 ? add('IFCDIRECTION((' + num(r[0] / l) + ',' + num(r[1] / l) + ',' + num(r[2] / l) + '))') : '$'; };
      if (/^(CABLE|CABLECARRIER|DUCT|PIPE|WIRELESS)$/.test(m.PredefinedType) || (m.PredefinedType === 'USERDEFINED' && p.objectType)) { kind = '.' + m.PredefinedType + '.'; used.PredefinedType = 1; }
      if (more.allows('IfcDistributionSystem', m.SystemType)) { system = '.' + m.SystemType + '.'; used.SystemType = 1; }
      var z = way(w[2]); var x = way(w[0]); if (z === '$' || x === '$') { z = '$'; x = '$'; }
      var place = add('IFCLOCALPLACEMENT(' + host.place + ',' + add('IFCAXIS2PLACEMENT3D(' + add('IFCCARTESIANPOINT((' + num(w[3][0]) + ',' + num(w[3][1]) + ',' + num(w[3][2]) + '))') + ',' + z + ',' + x + ')') + ')');
      var ref = add('IFCDISTRIBUTIONPORT(' + guid(p.path) + ',$,' + str(p.name) + ',' + str(p.description) + ',' + str(p.objectType) + ',' + place + ',$,' + (p.flow ? '.' + p.flow + '.' : '$') + ',' + kind + ',' + system + ')');
      written.set(id, { ref: ref, cls: 'IfcDistributionPort', orig: 'IfcDistributionPort', port: true, flows: !!p.flow, used: used });
      if (!nested.has(host.ref)) nested.set(host.ref, []);
      nested.get(host.ref).push(ref);
      taken(p.path);
    });
    nested.forEach(function (refs, host) { add('IFCRELNESTS(' + rel('nests') + ',$,$,$,' + host + ',' + list(refs) + ')'); });
    (more.ports || []).forEach(function (p) {
      var a = written.get(idOf(p.path));
      p.to.forEach(function (path) {
        var b = written.get(idOf(path)); if (!a || !a.port || !b || !b.port || a === b || joined[a.ref + b.ref] || joined[b.ref + a.ref]) return;
        joined[a.ref + b.ref] = 1; add('IFCRELCONNECTSPORTS(' + rel('ports') + ',$,$,$,' + a.ref + ',' + b.ref + ',$)');
      });
    });
    // The grids, in the storey or the other spatial structure they hang in. IFC wants axes in two directions at least.
    var point2 = function (p) { return add('IFCCARTESIANPOINT((' + num(p[0]) + ',' + num(p[1]) + '))'); };
    /** The circle a bent axis runs along ({x, y, r}), or null: every point of it within a thousandth of the radius. */
    var circleOf = function (pts) {
      var a = pts[0]; var b = pts[Math.floor(pts.length / 3)]; var c = pts[Math.floor(pts.length * 2 / 3)];
      var d = 2 * (a[0] * (b[1] - c[1]) + b[0] * (c[1] - a[1]) + c[0] * (a[1] - b[1]));
      if (pts.length < 4 || Math.abs(d) < 1e-9) return null;
      var s = function (p) { return p[0] * p[0] + p[1] * p[1]; };
      var x = (s(a) * (b[1] - c[1]) + s(b) * (c[1] - a[1]) + s(c) * (a[1] - b[1])) / d; var y = (s(a) * (c[0] - b[0]) + s(b) * (a[0] - c[0]) + s(c) * (b[0] - a[0])) / d;
      var r = Math.hypot(a[0] - x, a[1] - y);
      return pts.every(function (p) { return Math.abs(Math.hypot(p[0] - x, p[1] - y) - r) <= r * 1e-3; }) ? { x: x, y: y, r: r } : null;
    };
    parts.grids.forEach(function (x) {
      var host = written.get(idOf(x.host));
      if (!host || host.element || host.group || !x.axes.length) return;
      var z = x.axes[0].points[0][2]; var first = null; var sides = [[], []];
      x.axes.forEach(function (ax) {
        var p = ax.points; var q = p[p.length - 1]; var long = 0;
        p.forEach(function (o) { long = Math.max(long, Math.hypot(o[0] - p[0][0], o[1] - p[0][1])); });
        if (!(long > 1e-6)) return;
        var dx = q[0] - p[0][0]; var dy = q[1] - p[0][1]; var far = Math.hypot(dx, dy);
        var straight = far > 1e-6 && p.every(function (o) { return Math.abs((o[0] - p[0][0]) * dy - (o[1] - p[0][1]) * dx) <= far * long * 1e-4; });
        var circle = straight ? null : circleOf(p);
        if (!straight && !circle) return;
        var way = { straight: straight, x: straight ? dx / far : 0, y: straight ? dy / far : 0 };
        if (!first) first = way;
        var along = first.straight === straight && Math.abs(first.x * way.y - first.y * way.x) < 0.02;
        var curve;
        if (straight) curve = add('IFCPOLYLINE((' + point2(p[0]) + ',' + point2(q) + '))');
        else {
          curve = add('IFCCIRCLE(' + add('IFCAXIS2PLACEMENT2D(' + point2([circle.x, circle.y]) + ',$)') + ',' + num(circle.r) + ')');
          var mid = p[1]; var turn = (p[0][0] - circle.x) * (mid[1] - circle.y) - (p[0][1] - circle.y) * (mid[0] - circle.x);
          if (far > circle.r * 1e-3) curve = add('IFCTRIMMEDCURVE(' + curve + ',(' + point2(p[0]) + '),(' + point2(q) + '),' + (turn > 0 ? '.T.' : '.F.') + ',.CARTESIAN.)');
        }
        sides[along ? 0 : 1].push({ tag: ax.tag, curve: curve });
      });
      if (!sides[0].length || !sides[1].length) return;
      var lists = sides.map(function (side) { return list(side.map(function (s) { return add('IFCGRIDAXIS(' + str(s.tag) + ',' + s.curve + ',.T.)'); })); });
      var set = add('IFCGEOMETRICCURVESET(' + list(sides[0].concat(sides[1]).map(function (s) { return s.curve; })) + ')');
      var place = add('IFCLOCALPLACEMENT(' + host.place + ',' + add('IFCAXIS2PLACEMENT3D(' + add('IFCCARTESIANPOINT((0.,0.,' + num(z) + '))') + ',$,$)') + ')');
      var ref = add('IFCGRID(' + guid(x.path) + ',$,' + str(x.name) + ',$,$,' + place + ',' + add('IFCPRODUCTDEFINITIONSHAPE($,$,(' + add("IFCSHAPEREPRESENTATION(" + footprint() + ",'FootPrint','GeometricCurveSet',(" + set + '))') + '))') + ',' + lists[0] + ',' + lists[1] + ',$,.NOTDEFINED.)');
      add('IFCRELCONTAINEDINSPATIALSTRUCTURE(' + rel('contained') + ',$,$,$,(' + ref + '),' + host.ref + ')');
      facts.grids++;
      taken(x.path);
    });
    // After ElementType: PredefinedType, and what the class has more.
    var TYPE_TAIL = { IfcDoor: ['.NOTDEFINED.', '.NOTDEFINED.', '$', '$'], IfcWindow: ['.NOTDEFINED.', '.NOTDEFINED.', '$', '$'], IfcFurniture: ['.NOTDEFINED.', '$'] };
    parts.types.forEach(function (x) {
      var members = x.objects.map(function (p) { return written.get(idOf(p)); }).filter(function (w) { return w && w.element && !w.typed; });
      if (!members.length) return;
      var cls = members[0].cls;
      var m = moreOf(x.path); var used = {}; var same = cls === x.cls; var layers = layersOf(m, used); var tag = textOf(m, 'Tag', used);
      var tail = TYPE_TAIL[cls] ? filled(TYPE_TAIL[cls], same ? cls + 'Type' : '', m, cls, used) : same ? kindOf(m, cls, used, '.NOTDEFINED.') : '.NOTDEFINED.';
      var elementType = cls !== x.cls ? str(x.cls) : textOf(m, 'ElementType', used);
      var names = Object.keys(x.props).filter(function (k) { return !used[k]; });
      var sets = names.length ? '(' + add('IFCPROPERTYSET(' + rel('pset') + ',$,' + str('Pset_' + x.cls.replace(/^Ifc/, '') + 'Common') + ',$,' + list(names.map(function (k) {
        var v = x.props[k];
        return add('IFCPROPERTYSINGLEVALUE(' + str(k) + ',$,' + (typeof v === 'boolean' ? 'IFCBOOLEAN(' + (v ? '.T.' : '.F.') + ')' : typeof v === 'number' ? 'IFCREAL(' + num(v) + ')' : (v.length > 255 ? 'IFCTEXT(' : 'IFCLABEL(') + str(v) + ')') + ',$)');
      })) + ')') + ')' : '$';
      var ref = add(cls.toUpperCase() + 'TYPE(' + guid(x.path) + ',$,' + str(x.name || cls) + ',' + str(x.description) + ',$,' + sets + ',$,' + tag + ',' + elementType + ',' + tail + ')');
      if (layers) layered(ref, layers);
      members.forEach(function (w) { w.typed = true; w.typeUsed = used; w.typeLayers = layers; });
      add('IFCRELDEFINESBYTYPE(' + rel('type') + ',$,$,$,' + list(members.map(function (w) { return w.ref; })) + ',' + ref + ')');
      facts.types++;
      taken(x.path);
    });

    // Properties, quantities, materials and classifications of what was written.
    function value(p) {
      var v = p.value;
      if (v === null || v === undefined) return '$';
      switch (p.type) {
        case 1: return isFinite(Number(v)) ? 'IFCREAL(' + num(v) + ')' : 'IFCLABEL(' + str(v) + ')';
        case 2: return isFinite(Number(v)) ? 'IFCINTEGER(' + Math.round(Number(v)) + ')' : 'IFCLABEL(' + str(v) + ')';
        case 3: return 'IFCBOOLEAN(' + (v === true || v === 'true' ? '.T.' : '.F.') + ')';
        case 4: return 'IFCLOGICAL(' + (v === true || v === 'true' ? '.T.' : v === false || v === 'false' ? '.F.' : '.U.') + ')';
        case 7: return 'IFCTEXT(' + str(v) + ')';
        case 6: return 'IFCIDENTIFIER(' + str(v) + ')';
        default: { var t = typeof v === 'object' ? JSON.stringify(v) : String(v); return (t.length > 255 ? 'IFCTEXT(' : 'IFCLABEL(') + str(t) + ')'; }
      }
    }
    var QTY = ['IFCQUANTITYLENGTH', 'IFCQUANTITYAREA', 'IFCQUANTITYVOLUME', 'IFCQUANTITYCOUNT', 'IFCQUANTITYWEIGHT', 'IFCQUANTITYTIME', 'IFCQUANTITYCOUNT'];
    var materials = Object.create(null);
    var systems = Object.create(null);
    var refs = Object.create(null);
    written.forEach(function (w, id) {
      var mine = moreOf(e.getGlobalId(id));
      /** Whether a property is written as an attribute already, the node's own or its type's. */
      var gone = function (name) { return (w.used && w.used[name]) || (w.typeUsed && w.typeUsed[name] && mine[name] === undefined) || (name === 'ObjectType' && !w.keepsType) || /^(Name|Description)$/.test(name); };
      var psets = (r.properties && r.properties.getForEntity) ? (r.properties.getForEntity(id) || []) : [];
      // IFC wants one set of each name on an object: what the file says of it by the flat keys and under the set's own name goes together.
      var nameOf = function (ps) { return ps.name === 'IFC Properties' ? 'Pset_' + w.orig.replace(/^Ifc/, '') + 'Common' : ps.name; };
      var last = Object.create(null); var waiting = Object.create(null);
      psets.forEach(function (ps, i) { last[nameOf(ps)] = i; });
      psets.forEach(function (ps, at) {
        var props = ps.properties || []; var name = nameOf(ps);
        if (ps.name === 'Material') {
          var mat = props.find(function (p) { return p.name === 'Material'; });
          if (mat && w.layers) return;
          if (mat && w.typeLayers && w.typeLayers.name === mat.value) return;
          if (mat && mat.value) { var key = String(mat.value); (materials[key] = materials[key] || []).push(w.ref); return; }
        }
        var cls = props.length === 1 && props[0].name === 'class' && typeof props[0].value === 'string' && props[0].value.charAt(0) === '{' ? (function () { try { return JSON.parse(props[0].value); } catch (_e) { return null; } })() : null;
        if (cls && cls.code) {
          if (!systems[ps.name]) systems[ps.name] = add('IFCCLASSIFICATION($,$,$,' + str(ps.name) + ',$,$,$)');
          var rk = ps.name + '\n' + cls.code;
          if (!refs[rk]) refs[rk] = { ref: add('IFCCLASSIFICATIONREFERENCE(' + str(cls.uri) + ',' + str(cls.code) + ',$,' + systems[ps.name] + ',$,$)'), objects: [] };
          refs[rk].objects.push(w.ref);
          return;
        }
        var items = props.filter(function (p) { return p.name && !(ps.name === 'IFC Properties' && gone(p.name)) && !(ps.name === 'IFC - system' && ((p.name === 'partofsystem' && mine.groups.length) || (w.port && (p.name === 'connectsto' || (p.name === 'flowdirection' && w.flows))))) && !(w.typed && p.name === 'TypeName'); }).map(function (p) { return add('IFCPROPERTYSINGLEVALUE(' + str(p.name) + ',$,' + value(p) + ',$)'); });
        items = (waiting[name] || []).concat(items);
        if (last[name] !== at) { waiting[name] = items; return; }
        if (!items.length) return;
        var set = add('IFCPROPERTYSET(' + rel('pset') + ',$,' + str(name) + ',$,' + list(items) + ')');
        add('IFCRELDEFINESBYPROPERTIES(' + rel('defines') + ',$,$,$,(' + w.ref + '),' + set + ')');
        facts.properties += items.length;
      });
      var qsets = (r.quantities && r.quantities.getForEntity) ? (r.quantities.getForEntity(id) || []) : [];
      qsets.forEach(function (qs) {
        var items = (qs.quantities || []).filter(function (q) { return q.name && isFinite(Number(q.value)); }).map(function (q) {
          return add((QTY[q.type] || 'IFCQUANTITYCOUNT') + '(' + str(q.name) + ',$,$,' + num(q.value) + ',$)');
        });
        if (!items.length) return;
        var set = add('IFCELEMENTQUANTITY(' + rel('qto') + ',$,' + str(qs.name) + ',$,$,' + list(items) + ')');
        add('IFCRELDEFINESBYPROPERTIES(' + rel('defines') + ',$,$,$,(' + w.ref + '),' + set + ')');
        facts.quantities += items.length;
      });
    });
    Object.keys(materials).forEach(function (name) {
      add('IFCRELASSOCIATESMATERIAL(' + rel('material') + ',$,$,$,' + list(materials[name]) + ',' + materialOf(name) + ')');
      facts.materials++;
    });
    Object.keys(refs).forEach(function (k) {
      add('IFCRELASSOCIATESCLASSIFICATION(' + rel('classification') + ',$,$,$,' + list(refs[k].objects) + ',' + refs[k].ref + ')');
      facts.classifications++;
    });

    layerUsers.forEach(function (objects, set) { add('IFCRELASSOCIATESMATERIAL(' + rel('material') + ',$,$,$,' + list(objects) + ',' + set + ')'); facts.materials++; });
    var members = new Map();
    written.forEach(function (w, id) {
      moreOf(e.getGlobalId(id)).groups.forEach(function (path) {
        var g = r.pathToId ? written.get(r.pathToId.get(path)) : undefined;
        if (!g || !g.group || g === w) return;
        if (!members.has(g.ref)) members.set(g.ref, []);
        members.get(g.ref).push(w.ref);
      });
    });
    members.forEach(function (objects, group) { add('IFCRELASSIGNSTOGROUP(' + rel('group') + ',$,$,$,' + list(objects) + ',$,' + group + ')'); });

    var head = ['ISO-10303-21;', 'HEADER;', "FILE_DESCRIPTION(('ViewDefinition [ReferenceView]'),'2;1');",
      'FILE_NAME(' + str(info.name) + ',' + str(info.created) + ",(''),(''),'Dataspatium'," + str(info.reader) + ",'');",
      "FILE_SCHEMA(('IFC4X3_ADD2'));", 'ENDSEC;', 'DATA;'];
    return { text: head.concat(lines, ['ENDSEC;', 'END-ISO-10303-21;', '']).join('\n'), facts: facts, paths: paths };
  }

  /** Runs inside the worker, after IFClite's IFCX reader and dataspatiumIfcxStep. */
  function dataspatiumIfcxWorker() {
    'use strict';
    var asked = null;
    /** The turn of true north at a map position, from the main thread, which has the map systems. */
    function northAt(id, g) {
      if (!g || !g.IfcMapConversion) return Promise.resolve(null);
      return new Promise(function (resolve) { asked = resolve; self.postMessage({ id: id, map: { crs: String((g.IfcProjectedCRS && g.IfcProjectedCRS.Name) || ''), eastings: g.IfcMapConversion.Eastings, northings: g.IfcMapConversion.Northings, x: g.IfcMapConversion.XAxisAbscissa, y: g.IfcMapConversion.XAxisOrdinate } }); });
    }
    self.onmessage = function (ev) {
      var msg = ev.data || {};
      if (msg.answer !== undefined) { if (asked) asked(msg.trueNorth); return; }
      var X = self.IfcLiteIfcx;
      var files = msg.files || [];
      var head = new TextDecoder().decode(new Uint8Array(files[0].bytes, 0, Math.min(65536, files[0].bytes.byteLength)));
      var version = (/"ifcxVersion"\s*:\s*"([^"]{0,40})"/.exec(head) || [])[1] || '';
      var parts = { types: [], openings: [], grids: [] }; var removed = []; var frames = null; var more = null;
      var parsing = Promise.resolve().then(function () {
        var read = files.map(function (f) {
          var json;
          try { json = JSON.parse(new TextDecoder().decode(new Uint8Array(f.bytes))); } catch (e) { throw new Error(f.name + ': ' + ((e && e.message) || e)); }
          if (!json || typeof json !== 'object' || !Array.isArray(json.data) || !json.data.every(function (n) { return n && typeof n === 'object' && typeof n.path === 'string'; })) throw new Error(f.name + ': no list of nodes with paths in "data"');
          return json;
        });
        parts = dataspatiumIfcxParts(X, read);
        removed = dataspatiumIfcxRemoved(read);
        more = dataspatiumIfcxMore(read);
        if (msg.frames) frames = dataspatiumIfcxFrames(X, read);
      }).then(function () { return files.length > 1
        ? X.parseFederatedIfcx(files.map(function (f) { return { buffer: f.bytes, name: f.name }; }))
        : X.parseIfcx(files[0].bytes); });
      parsing.then(function (parsed) { return northAt(msg.id, parsed.georeferencing).then(function (turn) { msg.info.trueNorth = turn; return parsed; }); }).then(function (parsed) {
        parsed.parts = parts; parsed.more = more; parsed.removed = removed;
        var out = dataspatiumIfcxStep(parsed, msg.info);
        var cloud = dataspatiumIfcxLas(parsed.pointClouds);
        out.facts.version = version;
        out.facts.layers = files.length;
        out.facts.pointClouds = (parsed.pointClouds || []).length;
        out.facts.points = cloud ? cloud.points : 0;
        var bytes = new TextEncoder().encode(out.text);
        self.postMessage({ id: msg.id, ok: true, result: { bytes: bytes, facts: out.facts, cloud: cloud ? cloud.bytes : null, paths: msg.frames ? out.paths : null, frames: frames } }, cloud ? [bytes.buffer, cloud.bytes.buffer] : [bytes.buffer]);
      }).catch(function (err) {
        self.postMessage({ id: msg.id, ok: false, error: String((err && err.message) || err) });
      });
    };
    self.postMessage({ ready: true });
  }

  D.define('engines/ifcx', ['platform/components', 'engines/ifcx-parts', 'engines/ifcx-more', 'platform/turns'], (components, parts, more, turns) => {
    /** The reader's name in the manifest's components and in the asset registry (where a test puts the local copy). */
    const NAME = 'ifc-lite-ifcx/ifcx.js';
    /** The app's own address on GitHub Pages, where every version of the reader stays (F562 b). */
    const HOME = 'https://marwiss.github.io/Dataspatium/';
    const HEAD = 'Dataspatium.assets.register(' + JSON.stringify(NAME) + ',"text",';
    let seq = 0;

    /** The component as platform/components fetches it: the file vendor/manifest.js names, pinned by its SHA-256. */
    function spec() {
      const c = D.assets.component(NAME);
      if (!c) throw new Error(D.t('ifcx.err.missing'));
      const lib = D.assets.libraries()[c.library] || {};
      return { id: 'ifc-lite-ifcx', label: D.t('ifcx.component'), version: lib.version || null, urls: [HOME + c.file], sha256: c.sha256, size: c.size };
    }
    /**
     * The reader's script from the component's bytes: the file is a wrapper line, `Dataspatium.assets.register(name, "text", "…");`,
     * whose JSON string is read with JSON.parse, never run.
     * @param {ArrayBuffer|Uint8Array} bytes @returns {string}
     */
    function unwrap(bytes) {
      const text = new TextDecoder().decode(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes));
      const end = text.lastIndexOf(');');
      if (!text.startsWith(HEAD) || end < HEAD.length || text.slice(end + 2).trim()) throw new Error(D.t('ifcx.err.form'));
      const script = JSON.parse(text.slice(HEAD.length, end));
      if (typeof script !== 'string') throw new Error(D.t('ifcx.err.form'));
      return script;
    }
    /** A copy of the reader already in memory (the tests load the local file), else null. */
    async function loaded() {
      try { return await D.assets.loadText(NAME); } catch (_e) { return null; }
    }
    /** Whether the reader is at hand without the network: in memory, or fetched and still the pinned file. */
    async function ready() {
      if (D.assets.peek(NAME)) return true;
      try { return !!(await components.verified(spec())); } catch (_e) { return false; }
    }
    /**
     * The reader's script: in memory, cached, or fetched after consent (only on the user's action). Kept in memory afterwards.
     * @param {{onProgress?: Function, fetch?: Function}} [options] @returns {Promise<string>}
     */
    async function prepare(options = {}) {
      const have = await loaded();
      if (have) return have;
      const script = unwrap(await components.ensure(spec(), options));
      D.assets.provide(NAME, 'text', script);
      return script;
    }
    /**
     * Whether bytes are an IFCX file: JSON whose start has an `ifcxVersion`.
     * @param {Uint8Array} bytes @returns {boolean}
     */
    function isIfcx(bytes) {
      const start = new TextDecoder().decode(bytes.subarray(0, Math.min(bytes.length, 65536))).replace(/^﻿/, '').trimStart();
      return start.charAt(0) === '{' && /"ifcxVersion"\s*:/.test(start);
    }
    /** The turn of true north where the file puts the model on the map, degrees clockwise from its +Y; null in a system the app cannot convert. @param {{crs: string, eastings: number, northings: number, x?: number, y?: number}} map @returns {Promise<number|null>} */
    async function trueNorthAt(map) {
      try {
        const georef = await D.ensure(['draw'], () => D.require('data/georef'));
        return georef.trueNorthOf({ crs: map.crs, eastings: map.eastings, northings: map.northings, rotation: Math.atan2(Number(map.y) || 0, map.x === undefined ? 1 : Number(map.x)) * 180 / Math.PI });
      } catch (err) { D.log('ifcx', err); return null; }
    }
    /**
     * IFCX files (one, or a base and its layers, weakest first) as one IFC 4.3 file, in a worker started for this reading.
     * @param {Array<{name: string, bytes: Uint8Array}>} files
     * @param {{name?: string, created?: string, frames?: boolean, onProgress?: Function, fetch?: Function}} [options]
     * @returns {Promise<{bytes: Uint8Array, facts: any, cloud: Uint8Array|null, paths: Record<string, string>|null, frames: Record<string, any>|null}>}
     *   `cloud`: the file's point clouds as a LAS file; with `frames`, the path of each GlobalId and the nodes (ifcx-parts framesOf)
     */
    async function toIfc(files, options = {}) {
      if (!files.length) throw new Error(D.t('ifcx.err.nofile'));
      const script = await prepare(options);
      const lib = (D.assets.libraries()['ifc-lite-ifcx'] || {});
      // The writer is only declared; the worker function runs and calls it.
      const source = [script, dataspatiumIfcxStep, parts.partsOf, parts.lasOf, parts.removedOf, parts.framesOf, more.moreOf].map(String).join('\n') + '\n' + D.workers.functionSource(dataspatiumIfcxWorker);
      const copies = []; for (const f of files) copies.push({ name: f.name, bytes: (await turns.copy(f.bytes)).buffer });
      const worker = D.workers.create({ namespace: 'ifc-lite-ifcx', source, name: 'ifcx' });
      try {
        return await new Promise((resolve, reject) => {
          const id = ++seq;
          worker.onerror = (ev) => reject(new Error(String((ev && ev.message) || 'IFCX worker')));
          worker.onmessage = (ev) => {
            const msg = ev.data || {};
            if (msg.ready) {
              const info = { name: String(options.name || files[0].name.replace(/\.ifcx$/i, '') + '.ifc'), created: options.created || new Date().toISOString().slice(0, 19), reader: 'IFClite ' + (lib.version || '') + ' (@ifc-lite/ifcx)' };
              worker.postMessage({ id, files: copies, info, frames: !!options.frames }, copies.map((c) => c.bytes));
              return;
            }
            if (msg.id !== id) return;
            if (msg.map) { trueNorthAt(msg.map).then((trueNorth) => worker.postMessage({ answer: id, trueNorth })); return; }
            if (msg.ok) resolve({ bytes: new Uint8Array(msg.result.bytes), facts: msg.result.facts, cloud: msg.result.cloud ? new Uint8Array(msg.result.cloud) : null, paths: msg.result.paths, frames: msg.result.frames });
            else reject(new Error(D.t('ifcx.err.read', { message: String(msg.error || '') })));
          };
        });
      } finally { worker.terminate(); }
    }
    return { NAME, HOME, spec, unwrap, ready, prepare, isIfcx, toIfc, stepOf: dataspatiumIfcxStep };
  });
})();
