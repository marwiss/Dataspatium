// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What other programs' exports often leave wrong in an IFC file and model health does not see (P-300; the planning notes'
 * ifc-import-praxis.md, whose IP numbers stand at each check): one pass over the records in data/ifc-step's worker, without Python
 * and without calculating geometry. A finding may have proposals: a row each with the steps of the change set that would mend it. A
 * proposal is a guess that a person takes or leaves, never made by itself; where the file says two things, nothing is proposed.
 *   I01 doors and windows in no opening (IP-15)          I06 a whole with a shape of its own beside its parts' (IP-12)
 *   I02 a proxy or general class that is a known one (IP-01, IP-27)   I07 a face with holes that does not say which edge is the outer (PoC 18)
 *   I03 types that are the same twice (IP-13)            I08 the place on the map twice, or a program's default place (IP-10)
 *   I04 a standard property only in a set of the program's own (IP-19)   I09 names that hold the program's id (IP-31)
 *   I05 walls, slabs, beams and columns as facets (IP-16)   I10 building elements contained in a room (IP-22)
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;

  function dataspatiumImportScanWorker() {
    'use strict';
    var S = self.IfcStepGraph;
    var MOST_IDS = 500;  // the most elements of one step (ai/model-ops LIMITS.max_ids)
    var EXAMPLES = 20; var ROWS = 200; var KEPT = 5000;
    /** The most records read to compare types with each other. */
    var MOST_READ = 300000;
    // What the last word of a name says a thing is: the end of a Nordic or German compound, or the whole word.
    var WORDS = [
      [/(dörr|dörrar|dør|dører|dørr|garageport|tür|türen|garagentor|rolltor|schiebetor)$|^(tor|door|doors|gate|ovi|hurð)$/, 'IfcDoor'],
      [/(fönster|vindu|vinduer|vindue|fenster)$|^(window|windows|ikkuna|gluggi)$/, 'IfcWindow'],
      [/(räcke|räcken|ledstång|rekkverk|gelænder|håndløper|geländer|handlauf)$|^(railing|railings|handrail|balustrade|kaide)$/, 'IfcRailing'],
      [/(trappa|trappor|trapp|trappe|treppe|treppen)$|^(stair|stairs|staircase|portaat)$/, 'IfcStair'],
      [/(ramp|rampe|rampen)$|^(ramps|luiska)$/, 'IfcRamp'],
      [/(undertak|innertak|himling|unterdecke|unterdecken|abhangdecke)$|^(ceiling|ceilings|alakatto)$/, 'IfcCovering', 'CEILING'],
      [/(yttertak|takyta|flachdach|satteldach|pultdach|walmdach)$|^(tak|dach|roof|roofs|vesikatto)$/, 'IfcRoof'],
      [/(balk|balkar|bjelke|bjælke|balken|träger|unterzug|unterzüge)$|^(beam|beams|palkki)$/, 'IfcBeam'],
      [/(pelare|søyle|søjle|stütze|stützen|säule|säulen)$|^(column|columns|pilari)$/, 'IfcColumn'],
      [/(bjälklag|etasjeskiller|etagedæk|geschossdecke|geschossdecken|stahlbetondecke|betondecke|bodenplatte)$|^(slab|slabs|laatta)$/, 'IfcSlab'],
      [/(vägg|väggar|vegg|vegger|væg|vægge|(?<!vorhang|spund|lein)wand|(?<!vorhang|spund|lein)wände)$|^(wall|walls|seinä)$/, 'IfcWall'],
      [/(grundsula|fundament|fundamente)$|^(footing|footings|antura)$/, 'IfcFooting'],
      [/(glasfasad|glassfasade|glasfassade|vorhangfassade|vorhangwand)$/, 'IfcCurtainWall'],
      [/(aufzug|aufzüge|fahrstuhl)$|^(hiss|hissar|heis|elevator|elevators|lift|hissi)$/, 'IfcTransportElement', 'ELEVATOR'],
      [/(skåp|soffa|fåtölj|klesskap|kleiderschrank|bücherschrank|schreibtisch|esstisch)$|^(stuhl|stühle|tisch|tische|sessel|stol|stolar|bord|skrivbord|matbord|matstol|kontorsstol|säng|chair|chairs|table|tables|desk|desks|sofa|cabinet|cabinets|bed|wardrobe)$/, 'IfcFurniture'],
      [/(tvättställ|toalettstol|vask|waschbecken|waschtisch|badewanne|duschwanne|spülbecken|toilette)$|^(toilet|wc|washbasin|washbasins|sink|sinks|bathtub|shower|dusch|badkar)$/, 'IfcSanitaryTerminal'],
    ];
    // The classes a guess may name, and what IFC2X3 calls those it has no class for.
    var KNOWN = ['Door', 'Window', 'Railing', 'Stair', 'StairFlight', 'Ramp', 'RampFlight', 'Covering', 'Roof', 'Beam', 'Column', 'Slab', 'Wall', 'Footing', 'Pile', 'Member', 'Plate', 'CurtainWall', 'TransportElement', 'Furniture', 'SanitaryTerminal', 'ShadingDevice', 'Chimney'];
    var OLD = { IfcFurniture: 'IfcFurnishingElement', IfcSanitaryTerminal: 'IfcFlowTerminal', IfcShadingDevice: null, IfcChimney: null };
    var PRISMS = /^IFC(WALL|WALLSTANDARDCASE|SLAB|BEAM|COLUMN|MEMBER|PLATE|FOOTING|PILE|COVERING)$/;
    var FACETS = /^IFC(FACETEDBREP|FACETEDBREPWITHVOIDS|TRIANGULATEDFACESET|POLYGONALFACESET|SHELLBASEDSURFACEMODEL|FACEBASEDSURFACEMODEL|TRIANGULATEDIRREGULARNETWORK)$/;
    var GENERAL = /^IFC(BUILDINGELEMENTPROXY|PROXY|FLOWSEGMENT|FLOWTERMINAL|FLOWFITTING|FLOWCONTROLLER|FLOWMOVINGDEVICE|FLOWSTORAGEDEVICE|FLOWTREATMENTDEVICE|ENERGYCONVERSIONDEVICE|DISTRIBUTIONELEMENT|DISTRIBUTIONFLOWELEMENT|DISTRIBUTIONCONTROLELEMENT|BUILDINGELEMENT|BUILTELEMENT|FURNISHINGELEMENT)$/;
    var BUILT = /^IFC(WALL|WALLSTANDARDCASE|SLAB|BEAM|COLUMN|DOOR|WINDOW|ROOF|STAIR|STAIRFLIGHT|RAMP|RAMPFLIGHT|CURTAINWALL|MEMBER|PLATE|FOOTING|PILE)$/;
    // The standard property a program's own name means, and the classes whose Pset_…Common has it.
    var PROPERTIES = [
      { name: 'FireRating', re: /^(firerating|brandklass|brandteknikskklass|brandmotstånd|brannmotstand|brandmodstand|feuerwiderstand|feuerwiderstandsklasse)$/, of: /^(Wall|Slab|Beam|Column|Door|Window|Roof|Member|Plate|Covering|Stair|Ramp|CurtainWall)$/ },
      { name: 'AcousticRating', re: /^(acousticrating|ljudklass|lydklasse|schallschutzklasse)$/, of: /^(Wall|Slab|Door|Window|Roof|Plate|Covering|CurtainWall)$/ },
      { name: 'LoadBearing', re: /^(loadbearing|bärande|bærende|tragend)$/, of: /^(Wall|Slab|Beam|Column|Member|Plate)$/, flag: true },
    ];
    // Where programs lay a model that nobody has given a place: Revit's Boston.
    var DEFAULTS = [[42.3584, -71.0598], [42.2124, -71.0332]];

    /** @param {any} f data/ifc-step's scan of the file @param {string} schema */
    function answer(f, schema) {
      var rooted = S.rootedIndex(f); var tn = function (k) { return f.typeNames[f.types[k]]; };
      var old = /^IFC2X/i.test(schema);
      var at = function (v) { var k = v && v.r !== undefined ? f.indexOf[v.r] : -1; return k === undefined ? -1 : k; };
      var refs = function (v) { var out = []; (Array.isArray(v) ? v : []).forEach(function (x) { var k = at(x); if (k >= 0) out.push(k); }); return out; };
      var cache = new Map();
      /** A record's attributes, kept for the rooted ones. */
      var args = function (k) { var a = cache.get(k); if (!a) { a = S.argsOf(f, k); cache.set(k, a); } return a; };
      var text = function (v) { return typeof v === 'string' ? v.trim() : ''; };
      var value = function (v) { return v && v.t !== undefined ? v.v : v; };
      var checks = {};
      ['I01', 'I02', 'I03', 'I04', 'I05', 'I06', 'I07', 'I08', 'I09', 'I10'].forEach(function (id) { checks[id] = { count: 0, examples: [], ids: [], said: [], proposals: [], more: 0 }; });
      var put = function (id, k, detail) {
        var c = checks[id]; c.count++;
        if (k === null) { if (c.examples.length < EXAMPLES) c.examples.push({ id: null, guid: '', typ: '', namn: '', detail: detail || '' }); return; }
        var a = args(k);
        if (c.ids.length < KEPT) { c.ids.push(f.ids[k]); c.said.push([text(a[0]), detail || '']); }
        if (c.examples.length < EXAMPLES) c.examples.push({ id: f.ids[k], guid: text(a[0]), typ: S.className(tn(k)), namn: text(a[2]), detail: detail || '' });
      };
      /** A row: what it is about, what it proposes in words the card has, and its steps; a long list of elements as several steps. */
      var row = function (id, o, ks, stepOf) {
        var c = checks[id]; if (c.proposals.length >= ROWS) { c.more++; return; }
        var ids = ks.map(function (k) { return f.ids[k]; }); var steps = [];
        for (var i = 0; i < ids.length; i += MOST_IDS) steps.push(stepOf(ids.slice(i, i + MOST_IDS)));
        c.proposals.push(Object.assign({ n: ids.length, steps: steps, typ: S.className(tn(ks[0])), name: text(args(ks[0])[2]) }, o));
      };

      // ---- the relationships
      var typeOf = new Map(); var usedBy = new Map(); var psets = new Map(); var voided = new Set(); var fills = new Set(); var whole = new Map(); var kids = new Map(); var room = new Map(); var material = new Map(); var storeyOf = new Map();
      var push = function (map, key, v) { var l = map.get(key); if (l) l.push(v); else map.set(key, [v]); };
      rooted.byType.forEach(function (list, t) {
        var name = f.typeNames[t];
        if (name === 'IFCRELDEFINESBYTYPE') list.forEach(function (k) { var a = args(k); var type = at(a[5]); if (type >= 0) refs(a[4]).forEach(function (e) { typeOf.set(e, type); push(usedBy, type, e); }); });
        else if (name === 'IFCRELDEFINESBYPROPERTIES') list.forEach(function (k) { var a = args(k); var sets = Array.isArray(a[5]) ? refs(a[5]) : a[5] && a[5].t ? refs(a[5].v) : refs([a[5]]); refs(a[4]).forEach(function (e) { sets.forEach(function (s) { push(psets, e, s); }); }); });
        else if (name === 'IFCRELVOIDSELEMENT') list.forEach(function (k) { var h = at(args(k)[4]); if (h >= 0) voided.add(h); });
        else if (name === 'IFCRELFILLSELEMENT') list.forEach(function (k) { var e = at(args(k)[5]); if (e >= 0) fills.add(e); });
        else if (name === 'IFCRELAGGREGATES') list.forEach(function (k) { var a = args(k); var from = at(a[4]); if (from >= 0) refs(a[5]).forEach(function (e) { whole.set(e, from); push(kids, from, e); }); });
        else if (name === 'IFCRELCONTAINEDINSPATIALSTRUCTURE') list.forEach(function (k) { var a = args(k); var s = at(a[5]); if (s < 0) return; if (tn(s) === 'IFCSPACE') refs(a[4]).forEach(function (e) { room.set(e, s); }); });
        else if (name === 'IFCRELASSOCIATESMATERIAL') list.forEach(function (k) { var a = args(k); var m = at(a[5]); if (m >= 0) refs(a[4]).forEach(function (e) { material.set(e, m); }); });
      });
      // The parts of types stand nowhere in the building (P-2637): nothing is asked of them.
      var placeholders = S.typePartsOf(f, rooted);
      var each = function (re, fn) { rooted.byType.forEach(function (list, t) { if (re.test(f.typeNames[t])) list.forEach(function (k) { if (!placeholders.has(k)) fn(k); }); }); };

      // ---- the shapes: what kinds of items an element's body has, through mapped items, and whether a face lacks its outer edge
      var badShell = new Map();
      var shellBad = function (k) {
        if (badShell.has(k)) return badShell.get(k);
        var bad = refs(S.argsOf(f, k)[0]).some(function (face) {
          var bounds = refs(S.argsOf(f, face)[0]);
          return bounds.length > 1 && bounds.every(function (b) { return tn(b) === 'IFCFACEBOUND'; });
        });
        badShell.set(k, bad); return bad;
      };
      var itemMemo = new Map();
      /** {facets, other, bad} of a representation item. */
      var itemOf = function (k, depth) {
        if (itemMemo.has(k)) return itemMemo.get(k);
        var out = { facets: false, other: false, bad: false }; itemMemo.set(k, out);
        var n = tn(k); var a = null;
        var take = function (x) { out.facets = out.facets || x.facets; out.other = out.other || x.other; out.bad = out.bad || x.bad; };
        if (n === 'IFCMAPPEDITEM' && depth < 12) { a = S.argsOf(f, k); var map = at(a[0]); if (map >= 0) { var rep = at(S.argsOf(f, map)[1]); if (rep >= 0) refs(S.argsOf(f, rep)[3]).forEach(function (i) { take(itemOf(i, depth + 1)); }); } return out; }
        if (FACETS.test(n)) {
          out.facets = true;
          if (n === 'IFCFACETEDBREP' || n === 'IFCFACETEDBREPWITHVOIDS') { a = S.argsOf(f, k); out.bad = refs([a[0]]).concat(refs(a[1])).some(shellBad); }
          else if (n === 'IFCSHELLBASEDSURFACEMODEL' || n === 'IFCFACEBASEDSURFACEMODEL') out.bad = refs(S.argsOf(f, k)[0]).some(shellBad);
        } else out.other = true;
        return out;
      };
      var shapes = new Map();
      /** The same of an element's Body; null when it has none. */
      var shapeOf = function (k) {
        if (shapes.has(k)) return shapes.get(k);
        var p = at(args(k)[6]); var out = null;
        if (p >= 0 && tn(p) === 'IFCPRODUCTDEFINITIONSHAPE') refs(S.argsOf(f, p)[2]).forEach(function (r) {
          var a = S.argsOf(f, r); if (a[1] && text(a[1]).toLowerCase() !== 'body') return;
          refs(a[3]).forEach(function (i) { var x = itemOf(i, 0); out = out || { facets: false, other: false, bad: false }; out.facets = out.facets || x.facets; out.other = out.other || x.other; out.bad = out.bad || x.bad; });
        });
        shapes.set(k, out); return out;
      };

      // ---- the property sets of an element or a type: [{name, props: Map name → value}]
      var setMemo = new Map();
      var setOf = function (k) {
        if (setMemo.has(k)) return setMemo.get(k);
        var out = null;
        if (tn(k) === 'IFCPROPERTYSET') { var a = args(k); out = { name: text(a[2]), props: refs(a[4]).filter(function (p) { return tn(p) === 'IFCPROPERTYSINGLEVALUE'; }).map(function (p) { var x = S.argsOf(f, p); return [text(x[0]), value(x[2])]; }) }; }
        setMemo.set(k, out); return out;
      };
      var ownSets = function (e) { return (psets.get(e) || []).map(setOf).filter(Boolean); };
      var typeSets = function (e) { var ty = typeOf.get(e); return ty === undefined ? [] : refs(args(ty)[5]).map(setOf).filter(Boolean); };

      // I01: doors and windows in no opening, but not the panels of a curtain wall. A wall drawn with its holes is mended first (I05).
      each(/^IFC(DOOR|WINDOW)(STANDARDCASE)?$/, function (k) {
        if (fills.has(k) || whole.has(k)) return;
        put('I01', k);
        if (args(k)[6] !== null) row('I01', { key: 'fill' }, [k], function (ids) { return { tool: 'attach_fill', args: { ids: ids, host: null } }; });
      });

      // I02: what a general element is, by its type's class, its standard set or the last word of its names; one answer or none.
      var lawful = function (cls) { if (!old) return cls; return Object.prototype.hasOwnProperty.call(OLD, cls) ? OLD[cls] : cls; };
      var wordOf = function (name) {
        var hits = [];
        String(name || '').toLowerCase().split(/[:_,;()\/[\]–]| - /).forEach(function (part) {
          var words = part.split(/[^a-zåäöüßæøéð]+/).filter(function (w) { return w.length > 1 && !/^(mm|cm|st|typ|type|std|standard)$/.test(w); });
          var last = words[words.length - 1]; if (!last) return;
          for (var i = 0; i < WORDS.length; i++) if (/** @type {RegExp} */ (WORDS[i][0]).test(last)) { hits.push(WORDS[i][1] + (WORDS[i][2] ? '.' + WORDS[i][2] : '')); return; }
        });
        return hits;
      };
      /** The one class said and how it is known, or null. */
      var guessOf = function (k) {
        var ty = typeOf.get(k); var mine = tn(k);
        if (ty !== undefined && !old) {
          var own = tn(ty).replace(/TYPE$/, '');
          if (own !== mine && !GENERAL.test(own) && /TYPE$/.test(tn(ty))) return { to: S.className(own), why: 'type' };
        }
        var sets = {};
        ownSets(k).concat(typeSets(k)).forEach(function (s) { var m = /^Pset_([A-Za-z]+)Common$/.exec(s.name); if (m && KNOWN.indexOf(m[1]) >= 0) sets['Ifc' + m[1]] = 1; });
        var named = Object.keys(sets); if (named.length === 1) return { to: named[0], why: 'pset' }; if (named.length) return null;
        if (!/PROXY$/.test(mine)) return null;
        var hits = {};
        [text(args(k)[2]), text(args(k)[4]), ty === undefined ? '' : text(args(ty)[2])].forEach(function (n) { wordOf(n).forEach(function (h) { hits[h] = 1; }); });
        var words = Object.keys(hits); if (words.length !== 1) return null;
        var p = words[0].split('.'); return { to: p[0], predefined: p[1] || null, why: 'word' };
      };
      var groups = new Map();
      each(GENERAL, function (k) {
        if (args(k).length < 8) return;
        var g = guessOf(k); var to = g ? lawful(g.to) : null; var ty = typeOf.get(k);
        if (to ? to.toUpperCase() === tn(k) : !/PROXY$/.test(tn(k))) return;
        // Those of one type go together, since the type changes its class with them.
        var key = ty !== undefined ? 't' + ty : [to, g && g.predefined, g && g.why, text(args(k)[2]).replace(/[\d\s:.-]+$/, '')].join('|');
        var x = groups.get(key); if (!x) { x = { ks: [], to: to, predefined: g ? g.predefined || null : null, why: g ? g.why : '', type: ty, one: true }; groups.set(key, x); }
        if (x.to !== to) x.one = false;
        x.ks.push(k);
      });
      groups.forEach(function (x) {
        x.ks.forEach(function (k) { put('I02', k, x.one && x.to ? x.to : ''); });
        if (!x.to || !x.one) return;
        var others = x.type !== undefined && (usedBy.get(x.type) || []).length !== x.ks.length;
        row('I02', { key: 'class', to: x.to + (x.predefined ? ' ' + x.predefined : ''), why: x.why }, x.ks, function (ids) { return { tool: 'change_class', args: Object.assign({ ids: ids, ifc_class: x.to, predefined_type: x.predefined, object_type: null }, others || x.ks.length > MOST_IDS ? { detach: true } : {}) }; });
      });

      // I03: types of one class, name and content. What a type is, is its records without the ids of its own and the Tag.
      var read = 0; var hashes = new Map();
      var mix = function (h, s) { for (var i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0; return h; };
      var hashValue = function (v, depth) {
        if (v === null || v === undefined) return '$';
        if (Array.isArray(v)) return '(' + v.map(function (x) { return hashValue(x, depth); }).join(',') + ')';
        if (v.r !== undefined) { var k = at(v); return k < 0 ? '#' : 'h' + hashOf(k, depth + 1); }
        if (v.e !== undefined) return '.' + v.e; if (v.t !== undefined) return v.t + hashValue(v.v, depth);
        return typeof v === 'number' ? String(Math.round(v * 1e6) / 1e6) : 's' + v;
      };
      var hashOf = function (k, depth) {
        if (hashes.has(k)) return hashes.get(k);
        if (++read > MOST_READ || depth > 60) return 'x' + k;  // too much to compare: never the same as another
        hashes.set(k, 'c');
        var a = S.argsOf(f, k); var isRooted = f.b[f.starts[k] + 1] === 39 && f.b[f.starts[k] + 24] === 39 && (a[1] === null || (a[1] && a[1].r !== undefined));
        if (isRooted) a = a.slice(2);
        var parts = a.map(function (v) { var many = Array.isArray(v) && v.length && v[0] && v[0].r !== undefined && isRooted; var l = many ? v.map(function (x) { return hashValue(x, depth); }).sort() : null; return l ? l.join(',') : hashValue(v, depth); });
        var h = tn(k) + mix(2166136261, parts.join(';')).toString(36) + mix(5381, parts.join('|')).toString(36);
        hashes.set(k, h); return h;
      };
      var alike = new Map();
      each(/TYPE$|^IFC(DOOR|WINDOW)STYLE$/, function (k) { var a = args(k); if (a.length < 8 || !text(a[2])) return; push(alike, tn(k) + '|' + text(a[2]).toLowerCase(), k); });
      alike.forEach(function (list) {
        if (list.length < 2) return;
        var same = new Map();
        list.forEach(function (k) {
          var a = args(k); var m = material.get(k);
          // GlobalId, OwnerHistory and Tag (the eighth of an IfcTypeProduct) are each type's own.
          var parts = a.slice(2).map(function (v, i) { return i === 5 ? '' : Array.isArray(v) ? v.map(function (x) { return hashValue(x, 0); }).sort().join(',') : hashValue(v, 0); });
          push(same, parts.join(';') + '|' + (m === undefined ? '' : hashOf(m, 0)), k);
        });
        same.forEach(function (ks) {
          if (ks.length < 2) return;
          var n = function (k) { return (usedBy.get(k) || []).length; };
          var keep = ks.slice().sort(function (a, b) { return n(b) - n(a) || f.ids[a] - f.ids[b]; })[0]; var moved = [];
          ks.forEach(function (k) { if (k === keep) return; put('I03', k, '#' + f.ids[keep]); moved = moved.concat(usedBy.get(k) || []); });
          // The shape of a door or a window is its type's, so the core moves none of them to another type.
          if (moved.length && !/^IFC(DOOR|WINDOW)/.test(tn(keep))) row('I03', { key: 'type', to: text(args(keep)[2]) + ' #' + f.ids[keep], types: ks.length }, moved, function (ids) { return { tool: 'change_type', args: { ids: ids, type: f.ids[keep] } }; });
        });
      });

      // I04: a standard property that only a set of the program's own has.
      var given = new Map();
      each(/^IFC[A-Z]+$/, function (k) {
        var cls = S.className(tn(k)).replace(/^Ifc/, '').replace(/StandardCase$/, ''); if (!psets.has(k)) return;
        var wanted = PROPERTIES.filter(function (p) { return p.of.test(cls); }); if (!wanted.length) return;
        var own = ownSets(k); var std = 'Pset_' + cls + 'Common'; var has = {};
        own.concat(typeSets(k)).forEach(function (s) { if (s.name === std) s.props.forEach(function (p) { if (p[1] !== null && p[1] !== '') has[p[0]] = 1; }); });
        wanted.forEach(function (p) {
          if (has[p.name]) return;
          var found = [];
          own.forEach(function (s) { if (/^(Pset|Qto)_/.test(s.name)) return; s.props.forEach(function (x) { if (p.re.test(x[0].toLowerCase().replace(/[\s_.-]/g, ''))) found.push([x[1], s.name + '.' + x[0]]); }); });
          var values = {};
          found.forEach(function (x) {
            var v = x[0];
            if (p.flag) { var w = v && v.e !== undefined ? v.e : String(v === null ? '' : v).trim().toLowerCase(); v = /^(T|true|ja|yes|sant|wahr|1)$/.test(w) ? true : /^(F|false|nej|nei|nein|no|falskt|falsch|0)$/.test(w) ? false : null; } else v = typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : null;
            if (v !== null && v !== '' && v !== '-') values[JSON.stringify(v)] = x[1];
          });
          var list = Object.keys(values); if (!list.length) return;
          put('I04', k, values[list[0]] + ' = ' + list.map(function (v) { return JSON.parse(v); }).join(' / '));
          if (list.length === 1) push(given, JSON.stringify([std, p.name, JSON.parse(list[0]), values[list[0]]]), k);
        });
      });
      given.forEach(function (ks, key) {
        var x = JSON.parse(key);
        row('I04', { key: 'property', from: x[3], to: x[0] + '.' + x[1], value: x[2] }, ks, function (ids) { return { tool: 'set_properties', args: { ids: ids, pset: x[0], properties: [{ name: x[1], value: x[2] }] } }; });
      });

      // I05, I06, I07: the shapes.
      var facets = new Map();
      rooted.byType.forEach(function (list, t) {
        var name = f.typeNames[t]; if (/^IFC(REL|PROPERTY|ELEMENTQUANTITY|PROJECT|OPENING|ANNOTATION|GRID)|TYPE$|STYLE$/.test(name)) return;
        list.forEach(function (k) {
          var p = args(k)[6]; if (!p || p.r === undefined || at(p) < 0 || tn(at(p)) !== 'IFCPRODUCTDEFINITIONSHAPE') return;
          var s = shapeOf(k); if (!s) return;
          if (s.bad) put('I07', k);
          var parts = kids.get(k) || [];
          if (parts.length && !/^IFC(SITE|BUILDING|BUILDINGSTOREY|SPACE)$/.test(name) && parts.some(function (e) { return args(e)[6] !== null && shapeOf(e); })) {
            put('I06', k); row('I06', { key: 'shape' }, [k], function (ids) { return { tool: 'remove_representation', args: { ids: ids, identifier: null, empty: null, confirm: true } }; });
          }
          if (s.facets && !s.other && PRISMS.test(name)) { put('I05', k); var ty = typeOf.get(k); push(facets, name + '|' + (ty === undefined ? '' : ty), k); }
        });
      });
      facets.forEach(function (ks) {
        var ty = typeOf.get(ks[0]); var bare = /WALL|SLAB/.test(tn(ks[0])) && !ks.some(function (k) { return voided.has(k); });
        row('I05', { key: bare ? 'extrude.openings' : 'extrude', to: ty === undefined ? '' : text(args(ty)[2]) }, ks, function (ids) { return { tool: 'rebuild_as_extrusion', args: { ids: ids, tolerance: null, openings: bare ? true : null, first_layer: null } }; });
      });

      // I08: moved by a map conversion and by its own placement, or left where the program puts what has no place.
      var L = S.projectUnits(f, rooted.of).factors.LENGTHUNIT || 1; var mapped = f.typeNames.some(function (n) { return n === 'IFCMAPCONVERSION' || n === 'IFCMAPCONVERSIONSCALED'; });
      var sites = rooted.of('IFCSITE');
      var twice = mapped && sites.concat(rooted.of('IFCBUILDING')).some(function (k) {
        var p = args(k)[5]; if (!p) return false; var m = S.placementMatrix(f, p); var d = m ? Math.hypot(m.o[0], m.o[1]) * L : 0;
        if (d > 1000) { put('I08', k, 'twice'); return true; } return false;
      });
      var degrees = function (v) { return Array.isArray(v) ? v.reduce(function (s, x, i) { return s + (Number(x) || 0) / [1, 60, 3600, 3600e6][i]; }, 0) : null; };
      if (!twice && !mapped && sites.length) { var la = degrees(args(sites[0])[9]); var lo = degrees(args(sites[0])[10]); if (la !== null && lo !== null && DEFAULTS.some(function (d) { return Math.abs(d[0] - la) < 0.02 && Math.abs(d[1] - lo) < 0.02; })) put('I08', sites[0], 'default'); }

      // I09: "family:type:id" as a name. The id is kept as the Tag, by which versions are paired.
      var named = new Map();
      each(/^IFC(?!REL|PROPERTY|ELEMENTQUANTITY)(?!.*(TYPE|STYLE)$)/, function (k) {
        var a = args(k); if (a.length < 8 || typeof a[2] !== 'string') return;
        var m = /^(.+):([^:]+):(\d{3,})$/.exec(a[2].trim()); if (!m) return;
        put('I09', k, m[2].trim()); push(named, tn(k) + '|' + m[2].trim(), [k, m[3], text(a[7])]);
      });
      named.forEach(function (list, key) {
        var to = key.slice(key.indexOf('|') + 1); var all = new Map(list.map(function (x) { return [f.ids[x[0]], x]; }));
        row('I09', { key: 'name', to: to }, list.map(function (x) { return x[0]; }), function (ids) {
          return { tool: 'set_attributes', args: { items: ids.map(function (id) { var x = all.get(id); return Object.assign({ id: id, name: to }, x[2] ? {} : { tag: x[1] }); }) } };
        });
      });

      // I10: building elements that a room contains belong to the room's storey.
      var moved = new Map();
      room.forEach(function (s, e) {
        if (!BUILT.test(tn(e))) return;
        put('I10', e, text(args(s)[2])); var up = whole.get(s); for (var i = 0; up !== undefined && tn(up) !== 'IFCBUILDINGSTOREY' && i < 20; i++) up = whole.get(up);
        if (up !== undefined) push(moved, up, e);
      });
      moved.forEach(function (ks, s) { row('I10', { key: 'storey', to: text(args(s)[2]) || '#' + f.ids[s] }, ks, function (ids) { return { tool: 'assign', args: { ids: ids, storey: null, material: null, container: f.ids[s] } }; }); });
      return { schema: schema, checks: checks };
    }
    self.IfcStepImport = { answer: answer };
  }

  D.define('data/import-scan', [], () => ({ workerSource: () => '\n' + D.workers.functionSource(dataspatiumImportScanWorker) }));
})();
