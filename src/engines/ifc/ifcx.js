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
 * quantities, materials, classifications given as {code, uri} and the georeferencing (IfcProjectedCRS and IfcMapConversion). Types,
 * openings and point clouds are counted, not written. The IFCX header's author is never copied.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;

  /**
   * IFClite's parse result as an IFC 4.3 STEP text. Runs in the worker; a named function without outer references.
   * @param {any} r IFClite's IfcxParseResult @param {{name: string, created: string, reader: string, project?: string}} info
   * @returns {{text: string, facts: any}}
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
      for (var i = 0; i < s.length; i++) {
        var c = s.charCodeAt(i);
        if (c === 39) out += "''";
        else if (c === 92) out += '\\\\';
        else if (c >= 32 && c < 127) out += s[i];
        else {
          var hex = '';
          while (i < s.length && (s.charCodeAt(i) < 32 || s.charCodeAt(i) >= 127)) { hex += ('000' + s.charCodeAt(i).toString(16).toUpperCase()).slice(-4); i++; }
          i--;
          out += '\\X2\\' + hex + '\\X0\\';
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
    var used = Object.create(null);
    function guid(seed) {
      var m = /^([0-9a-f]{8})-?([0-9a-f]{4})-?([0-9a-f]{4})-?([0-9a-f]{4})-?([0-9a-f]{12})$/i.exec(String(seed || ''));
      var g = guidOf(m ? (m[1] + m[2] + m[3] + m[4] + m[5]).toLowerCase() : hash128(info.name + '\n' + seed));
      while (used[g]) g = guidOf(hash128(g));
      used[g] = true;
      return str(g);
    }

    var e = r.entities;
    var classOf = function (id) { return String(e.getTypeName(id) || ''); };
    var SPATIAL = { IfcSite: 14, IfcBuilding: 12, IfcBuildingStorey: 10, IfcSpace: 11 };
    var SPATIAL_LIKE = /^Ifc(Facility|FacilityPart|Bridge|BridgePart|Road|RoadPart|Railway|RailwayPart|MarineFacility|MarinePart|BuildingStorey|Building|Site|Space|SpatialZone|ExternalSpatialElement)$/;
    // Classes written as themselves, by the number of attributes after Tag in IFC 4.3 (PredefinedType first): the rest become proxies.
    var NINE = ('IfcWall IfcSlab IfcRoof IfcBeam IfcColumn IfcMember IfcPlate IfcCovering IfcFooting IfcRailing IfcRamp IfcRampFlight IfcStair ' +
      'IfcCurtainWall IfcChimney IfcShadingDevice IfcFurniture IfcBuildingElementProxy IfcPipeSegment IfcPipeFitting IfcDuctSegment ' +
      'IfcDuctFitting IfcAirTerminal IfcLightFixture IfcSanitaryTerminal IfcCableSegment IfcGeographicElement IfcTransportElement').split(' ');
    var EXTRA = { IfcDoor: ['$', '$', '.NOTDEFINED.', '.NOTDEFINED.', '$'], IfcWindow: ['$', '$', '.NOTDEFINED.', '.NOTDEFINED.', '$'], IfcStairFlight: ['$', '$', '$', '$', '.NOTDEFINED.'], IfcPile: ['.NOTDEFINED.', '$'] };
    var SKIP = /^(IfcProject|IfcMaterial.*|.*Type|.*Style|IfcOpeningElement|IfcVoidingFeature|IfcGrid|IfcAnnotation|IfcPointCloud.*)$/;
    var facts = { entities: r.entityCount || e.count, elements: 0, proxies: 0, spatial: 0, meshes: 0, triangles: 0, skipped: {}, properties: 0, quantities: 0, materials: 0, classifications: 0, georeferenced: false };

    // The frame: units, contexts and the project.
    var origin = add('IFCCARTESIANPOINT((0.,0.,0.))');
    var metre = add('IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.)');
    var units = add('IFCUNITASSIGNMENT(' + list([metre, add('IFCSIUNIT(*,.AREAUNIT.,$,.SQUARE_METRE.)'), add('IFCSIUNIT(*,.VOLUMEUNIT.,$,.CUBIC_METRE.)'),
      add('IFCSIUNIT(*,.PLANEANGLEUNIT.,$,.RADIAN.)'), add('IFCSIUNIT(*,.MASSUNIT.,.KILO.,.GRAM.)'), add('IFCSIUNIT(*,.TIMEUNIT.,$,.SECOND.)')]) + ')');
    var context = add("IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05," + add('IFCAXIS2PLACEMENT3D(' + origin + ',$,$)') + ',$)');
    var body = add("IFCGEOMETRICREPRESENTATIONSUBCONTEXT('Body','Model',*,*,*,*," + context + ',$,.MODEL_VIEW.,$)');
    var h = r.spatialHierarchy || {};
    var root = h.project || null;
    var projectId = root ? root.expressId : null;
    var project = add('IFCPROJECT(' + guid(projectId !== null ? e.getGlobalId(projectId) : 'project') + ',$,' + str((projectId !== null && e.getName(projectId)) || info.project || info.name) + ',$,$,$,$,(' + context + '),' + units + ')');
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
        var common = guid(e.getGlobalId(child.expressId)) + ',$,' + str(e.getName(child.expressId) || child.name) + ',' + str(e.getDescription && e.getDescription(child.expressId)) + ',' + str(cls !== orig ? orig : (e.getObjectType && e.getObjectType(child.expressId))) + ',' + place + ',' + shapeOf(child.expressId) + ',$,.ELEMENT.';
        var tail = cls === 'IfcSite' ? ',$,$,$,$,$' : cls === 'IfcBuilding' ? ',$,$,$' : cls === 'IfcBuildingStorey' ? ',$' : ',.NOTDEFINED.,$';
        var ref = add(cls.toUpperCase() + '(' + common + tail + ')');
        written.set(child.expressId, { ref: ref, cls: cls, orig: orig, place: place });
        facts.spatial++;
        kids.push(ref);
        (child.elements || []).forEach(function (el) {
          var was = containerOf.get(el);
          // A space does not hold an element that a storey or other structure around it holds.
          if (!was || (was.cls === 'IfcSpace' && cls !== 'IfcSpace')) containerOf.set(el, { ref: ref, cls: cls, place: place });
        });
        writeSpatial(child, ref, cls, place);
      });
      if (kids.length) add('IFCRELAGGREGATES(' + rel('aggregates') + ',$,$,$,' + parentRef + ',' + list(kids) + ')');
    }
    if (root) writeSpatial(root, project, null, null);

    // The elements: every entity that is not the project, spatial, a type, a material or a style.
    var byContainer = new Map();
    var fallback = null;
    for (var i = 0; i < e.count; i++) {
      var id = e.expressId[i];
      if (id === projectId || written.has(id)) continue;
      var orig = classOf(id);
      if (SKIP.test(orig) || SPATIAL_LIKE.test(orig)) { facts.skipped[orig] = (facts.skipped[orig] || 0) + 1; continue; }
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
      var predefined = known ? '.NOTDEFINED.' : '.USERDEFINED.';
      var args = guid(e.getGlobalId(id)) + ',$,' + str(e.getName(id)) + ',' + str(e.getDescription && e.getDescription(id)) + ',' + str(objectType) + ',' + placement(holder.place) + ',' + shapeOf(id) + ',$';
      var ref2 = add(cls.toUpperCase() + '(' + args + ',' + (EXTRA[cls] ? EXTRA[cls].join(',') : predefined) + ')');
      written.set(id, { ref: ref2, cls: cls, orig: orig });
      facts.elements++;
      if (!byContainer.has(holder.ref)) byContainer.set(holder.ref, []);
      byContainer.get(holder.ref).push(ref2);
    }
    byContainer.forEach(function (items, holderRef) { add('IFCRELCONTAINEDINSPATIALSTRUCTURE(' + rel('contained') + ',$,$,$,' + list(items) + ',' + holderRef + ')'); });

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
      var psets = (r.properties && r.properties.getForEntity) ? (r.properties.getForEntity(id) || []) : [];
      psets.forEach(function (ps) {
        var props = ps.properties || [];
        if (ps.name === 'Material') {
          var mat = props.find(function (p) { return p.name === 'Material'; });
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
        var items = props.filter(function (p) { return p.name; }).map(function (p) { return add('IFCPROPERTYSINGLEVALUE(' + str(p.name) + ',$,' + value(p) + ',$)'); });
        if (!items.length) return;
        var name = ps.name === 'IFC Properties' ? 'Pset_' + w.orig.replace(/^Ifc/, '') + 'Common' : ps.name;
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
      add('IFCRELASSOCIATESMATERIAL(' + rel('material') + ',$,$,$,' + list(materials[name]) + ',' + add('IFCMATERIAL(' + str(name) + ',$,$)') + ')');
      facts.materials++;
    });
    Object.keys(refs).forEach(function (k) {
      add('IFCRELASSOCIATESCLASSIFICATION(' + rel('classification') + ',$,$,$,' + list(refs[k].objects) + ',' + refs[k].ref + ')');
      facts.classifications++;
    });

    var head = ['ISO-10303-21;', 'HEADER;', "FILE_DESCRIPTION(('ViewDefinition [ReferenceView]'),'2;1');",
      'FILE_NAME(' + str(info.name) + ',' + str(info.created) + ",(''),(''),'Dataspatium'," + str(info.reader) + ",'');",
      "FILE_SCHEMA(('IFC4X3_ADD2'));", 'ENDSEC;', 'DATA;'];
    return { text: head.concat(lines, ['ENDSEC;', 'END-ISO-10303-21;', '']).join('\n'), facts: facts };
  }

  /** Runs inside the worker, after IFClite's IFCX reader and dataspatiumIfcxStep. */
  function dataspatiumIfcxWorker() {
    'use strict';
    self.onmessage = function (ev) {
      var msg = ev.data || {};
      var X = self.IfcLiteIfcx;
      var files = msg.files || [];
      var head = new TextDecoder().decode(new Uint8Array(files[0].bytes, 0, Math.min(65536, files[0].bytes.byteLength)));
      var version = (/"ifcxVersion"\s*:\s*"([^"]{0,40})"/.exec(head) || [])[1] || '';
      var parsing = files.length > 1
        ? X.parseFederatedIfcx(files.map(function (f) { return { buffer: f.bytes, name: f.name }; }))
        : X.parseIfcx(files[0].bytes);
      parsing.then(function (parsed) {
        var out = dataspatiumIfcxStep(parsed, msg.info);
        out.facts.version = version;
        out.facts.layers = files.length;
        out.facts.pointClouds = (parsed.pointClouds || []).length;
        var bytes = new TextEncoder().encode(out.text);
        self.postMessage({ id: msg.id, ok: true, result: { bytes: bytes, facts: out.facts } }, [bytes.buffer]);
      }).catch(function (err) {
        self.postMessage({ id: msg.id, ok: false, error: String((err && err.message) || err) });
      });
    };
    self.postMessage({ ready: true });
  }

  D.define('engines/ifcx', ['platform/components'], (components) => {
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
    /**
     * IFCX files (one, or a base and its layers, weakest first) as one IFC 4.3 file, in a worker started for this reading.
     * @param {Array<{name: string, bytes: Uint8Array}>} files
     * @param {{name?: string, created?: string, onProgress?: Function, fetch?: Function}} [options]
     * @returns {Promise<{bytes: Uint8Array, facts: any}>}
     */
    async function toIfc(files, options = {}) {
      if (!files.length) throw new Error(D.t('ifcx.err.nofile'));
      const script = await prepare(options);
      const lib = (D.assets.libraries()['ifc-lite-ifcx'] || {});
      // The writer is only declared; the worker function runs and calls it.
      const source = script + '\n' + dataspatiumIfcxStep.toString() + '\n' + D.workers.functionSource(dataspatiumIfcxWorker);
      const worker = D.workers.create({ namespace: 'ifc-lite-ifcx', source, name: 'ifcx' });
      try {
        return await new Promise((resolve, reject) => {
          const id = ++seq;
          worker.onerror = (ev) => reject(new Error(String((ev && ev.message) || 'IFCX worker')));
          worker.onmessage = (ev) => {
            const msg = ev.data || {};
            if (msg.ready) {
              const copies = files.map((f) => ({ name: f.name, bytes: f.bytes.slice().buffer }));
              const info = { name: String(options.name || files[0].name.replace(/\.ifcx$/i, '') + '.ifc'), created: options.created || new Date().toISOString().slice(0, 19), reader: 'IFClite ' + (lib.version || '') + ' (@ifc-lite/ifcx)' };
              worker.postMessage({ id, files: copies, info }, copies.map((c) => c.bytes));
              return;
            }
            if (msg.id !== id) return;
            if (msg.ok) resolve({ bytes: new Uint8Array(msg.result.bytes), facts: msg.result.facts });
            else reject(new Error(D.t('ifcx.err.read', { message: String(msg.error || '') })));
          };
        });
      } finally { worker.terminate(); }
    }
    return { NAME, HOME, spec, unwrap, ready, prepare, isIfcx, toIfc, stepOf: dataspatiumIfcxStep };
  });
})();
