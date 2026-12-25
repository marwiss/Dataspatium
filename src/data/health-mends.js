// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What the file itself says about the elements model health finds without a storey (H04) and without a type (H07), for Rätta in the
 * card Brister (P-874; analysis/health-mends): the storeys with their levels, the elements that are to be placed with what they are
 * whole of, and for each untyped element the one type that elements like it have. One pass in data/ifc-step's worker. Like is the
 * same class with the same shape, or the same designation of type (ObjectType, or a name that is a type's) with the same section
 * (a wall's thickness, a slab's depth, a beam's profile), and never another material or PredefinedType. What several types fit, or none, is counted as left.
 * A wall or a slab gets a type only where the core gives it one in place (edit_wall, edit_slab) and its shape stays: in a storey,
 * drawn as the core reads it, and as thick as the type's layers.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;

  function dataspatiumHealthMendsWorker() {
    'use strict';
    var S = self.IfcStepGraph;
    /** The most records read to compare shapes with each other. */
    var MOST_READ = 300000;

    /** @param {any} f data/ifc-step's scan of the file @param {number[]} outside H04's STEP ids @param {number[]} untyped H07's */
    function answer(f, outside, untyped) {
      var rooted = S.rootedIndex(f); var tn = function (k) { return f.typeNames[f.types[k]]; };
      var L = S.projectUnits(f, rooted.of).factors.LENGTHUNIT || 1;
      var at = function (v) { var k = v && v.r !== undefined ? f.indexOf[v.r] : -1; return k === undefined ? -1 : k; };
      var refs = function (v) { var out = []; (Array.isArray(v) ? v : []).forEach(function (x) { var k = at(x); if (k >= 0) out.push(k); }); return out; };
      var text = function (v) { return typeof v === 'string' ? v.trim() : ''; };
      var cache = new Map();
      var args = function (k) { var a = cache.get(k); if (!a) { a = S.argsOf(f, k); cache.set(k, a); } return a; };
      var index = function (ids) { return (ids || []).map(function (id) { return f.indexOf[id]; }).filter(function (k) { return k !== undefined && k >= 0; }); };
      var plain = function (n) { return n.replace(/(STANDARDCASE|ELEMENTEDCASE)$/, ''); };

      var whole = new Map(); var kids = new Map(); var nested = new Set(); var filled = new Map(); var host = new Map(); var typeOf = new Map(); var material = new Map(); var storeyed = new Set();
      rooted.byType.forEach(function (list, t) {
        var name = f.typeNames[t];
        if (name === 'IFCRELAGGREGATES' || name === 'IFCRELNESTS') list.forEach(function (k) { var a = args(k); var from = at(a[4]); if (from < 0) return; refs(a[5]).forEach(function (e) { if (whole.has(e)) return; whole.set(e, from); if (name === 'IFCRELNESTS') nested.add(e); var l = kids.get(from); if (l) l.push(e); else kids.set(from, [e]); }); });
        else if (name === 'IFCRELFILLSELEMENT') list.forEach(function (k) { var a = args(k); var o = at(a[4]); var e = at(a[5]); if (o >= 0 && e >= 0) filled.set(e, o); });
        else if (name === 'IFCRELVOIDSELEMENT') list.forEach(function (k) { var a = args(k); var h = at(a[4]); var o = at(a[5]); if (o >= 0 && h >= 0) host.set(o, h); });
        else if (name === 'IFCRELDEFINESBYTYPE') list.forEach(function (k) { var a = args(k); var type = at(a[5]); if (type >= 0) refs(a[4]).forEach(function (e) { typeOf.set(e, type); }); });
        else if (name === 'IFCRELCONTAINEDINSPATIALSTRUCTURE') list.forEach(function (k) { var a = args(k); var s = at(a[5]); if (s >= 0 && tn(s) === 'IFCBUILDINGSTOREY') refs(a[4]).forEach(function (e) { storeyed.add(e); }); });
        else if (name === 'IFCRELASSOCIATESMATERIAL') list.forEach(function (k) { var a = args(k); var m = at(a[5]); if (m >= 0) refs(a[4]).forEach(function (e) { material.set(e, m); }); });
      });

      // ---- the storeys, and the elements to place: the outermost whole of each found, since its parts and doors go with it
      var storeys = !outside.length ? [] : rooted.of('IFCBUILDINGSTOREY').map(function (k) {
        var a = args(k); var m = a[5] === null ? null : S.placementMatrix(f, a[5]);
        return { id: f.ids[k], name: text(a[2]) || '#' + f.ids[k], z: m ? m.o[2] * L : null, building: whole.has(k) ? f.ids[whole.get(k)] : 0 };
      });
      var out = index(outside); var missing = new Set(out); var tops = new Map(); var lost = 0;
      out.forEach(function (k) {
        var up = k;
        for (var i = 0; i < 64; i++) {
          if (whole.has(up)) up = whole.get(up); else if (filled.has(up)) { var h = host.get(filled.get(up)); if (h === undefined) { up = -1; break; } up = h; } else break;
        }
        if (up < 0 || !missing.has(up)) { lost++; return; }
        var x = tops.get(up); if (!x) { x = { id: f.ids[up], type: tn(up), n: 0, bodies: [] }; tops.set(up, x); }
        x.n++;
      });
      tops.forEach(function (x, k) {
        // A whole without a shape of its own stands where its parts stand.
        var list = args(k)[6] !== null ? [k] : []; var left = list.length ? [] : (kids.get(k) || []).slice();
        while (left.length && list.length < 5000) { var e = left.pop(); if (args(e)[6]) list.push(e); left = left.concat(kids.get(e) || []); }
        x.bodies = list.map(function (e) { return { id: f.ids[e], type: tn(e) }; });
      });

      // ---- the types of elements alike
      var read = 0; var hashes = new Map();
      var mix = function (h, s) { for (var i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0; return h; };
      var hashValue = function (v, depth) {
        if (v === null || v === undefined) return '$';
        if (Array.isArray(v)) return '(' + v.map(function (x) { return hashValue(x, depth); }).join(',') + ')';
        if (v.r !== undefined) { var k = at(v); return k < 0 ? '#' : hashOf(k, depth + 1); }
        if (v.e !== undefined) return '.' + v.e; if (v.t !== undefined) return v.t + hashValue(v.v, depth);
        return typeof v === 'number' ? String(Math.round(v * 1e6) / 1e6) : 's' + v;
      };
      var hashOf = function (k, depth) {
        if (hashes.has(k)) return hashes.get(k);
        if (++read > MOST_READ || depth > 60) return 'x' + k;  // too much to compare: never the same as another
        hashes.set(k, 'c');
        var s = S.argsOf(f, k).map(function (v) { return hashValue(v, depth); }).join(';');
        var h = 'h' + tn(k) + mix(2166136261, s).toString(36) + mix(5381, s).toString(36);
        hashes.set(k, h); return h;
      };
      var form = function (k) { var p = at(args(k)[6]); return p < 0 ? null : hashOf(p, 0); };
      /** The one solid of an element's body, through a mapped shape and the cuts in it; -1 for any other. */
      var solidOf = function (k) {
        var p = at(args(k)[6]); if (p < 0) return -1; var items = [];
        refs(S.argsOf(f, p)[2]).forEach(function (r) { var a = S.argsOf(f, r); if (!a[1] || text(a[1]).toLowerCase() === 'body') items = items.concat(refs(a[3])); });
        for (var i = 0; i < 24 && items.length === 1; i++) {
          var n = tn(items[0]); var a = S.argsOf(f, items[0]);
          if (n === 'IFCEXTRUDEDAREASOLID') return items[0];
          if (n === 'IFCMAPPEDITEM') { var map = at(a[0]); var rep = map < 0 ? -1 : at(S.argsOf(f, map)[1]); items = rep < 0 ? [] : refs(S.argsOf(f, rep)[3]); }
          else if (n === 'IFCBOOLEANCLIPPINGRESULT' || n === 'IFCBOOLEANRESULT') items = refs([a[1]]);
          else return -1;
        }
        return -1;
      };
      /** What elements of one type have in common though they are of different length: null when the shape does not say it. */
      var section = function (k) {
        var cls = plain(tn(k)); var s = solidOf(k); if (s < 0) return null;
        var a = S.argsOf(f, s); var mm = function (v) { return typeof v === 'number' ? Math.round(v * L * 1000) : null; }; var profile = at(a[0]);
        if (/^IFC(SLAB|COVERING|PLATE)$/.test(cls)) return mm(a[3]) === null ? null : 'd' + mm(a[3]);
        if (profile < 0) return null;
        if (cls === 'IFCWALL') { var p = S.argsOf(f, profile); return tn(profile) === 'IFCRECTANGLEPROFILEDEF' && mm(p[3]) !== null && mm(p[4]) !== null ? 'w' + Math.min(mm(p[3]), mm(p[4])) : null; }
        return /^IFC(BEAM|COLUMN|MEMBER|PILE)$/.test(cls) ? 'p' + hashOf(profile, 0) : null;
      };
      /** The names of its type that an element carries: ObjectType, and "family:type:id" without the id; `all`: any name it has. */
      var words = function (k, all) { var a = args(k); var m = /^(.+):\d{3,}$/.exec(text(a[2])); return [text(a[4]), m ? m[1] : all ? text(a[2]) : ''].filter(Boolean).map(function (x) { return x.toLowerCase(); }); };
      var stuff = function (k) { var m = material.get(k); if (m === undefined) return null; if (/USAGE$/.test(tn(m))) { var set = at(S.argsOf(f, m)[0]); if (set >= 0) m = set; } return hashOf(m, 0); };
      var kindOf = function (k) { var v = args(k)[8]; return v && v.e !== undefined && v.e !== 'NOTDEFINED' ? v.e : ''; };

      /** The thickness of a type's layers in millimetres, its own or those of an element with it; null without layers. */
      var layersOf = function (type) {
        var set = -1; var take = function (k) { var m = material.get(k); if (set >= 0 || m === undefined) return; if (tn(m) === 'IFCMATERIALLAYERSET') set = m; else if (tn(m) === 'IFCMATERIALLAYERSETUSAGE') set = at(S.argsOf(f, m)[0]); };
        take(type); if (set < 0) typeOf.forEach(function (of, e) { if (of === type) take(e); });
        if (set < 0) return null;
        var sum = refs(S.argsOf(f, set)[0]).reduce(function (n, l) { var v = S.argsOf(f, l)[1]; if (v && v.v !== undefined) v = v.v; return n + (typeof v === 'number' ? v : 0); }, 0);
        return sum > 0 ? Math.round(sum * L * 1000) : null;
      };
      /** Whether a wall's Axis is one straight line along its x. */
      var straight = function (k) {
        var p = at(args(k)[6]); var line = null; if (p < 0) return false;
        refs(S.argsOf(f, p)[2]).forEach(function (r) {
          var a = S.argsOf(f, r); if (text(a[1]) !== 'Axis' || line) return; var c = refs(a[3])[0]; if (c === undefined) return;
          if (tn(c) === 'IFCPOLYLINE') line = refs(S.argsOf(f, c)[0]).map(function (q) { return S.argsOf(f, q)[0]; });
          else if (tn(c) === 'IFCINDEXEDPOLYCURVE') { var l = at(S.argsOf(f, c)[0]); line = l < 0 ? null : S.argsOf(f, l)[0]; }
        });
        return !!line && line.length === 2 && Array.isArray(line[0]) && Array.isArray(line[1]) && Math.abs(line[0][1] - line[1][1]) * L <= 1e-5 && Math.abs(line[0][0] - line[1][0]) * L >= 0.01;
      };
      /** Why a wall or a slab cannot get a type where it stands: 'place' (in no storey) or 'form'; '' for all else. */
      var held = function (k, type) {
        var cls = plain(tn(k)); if (cls !== 'IFCWALL' && cls !== 'IFCSLAB') return '';
        var up = k; for (var i = 0; i < 64 && !storeyed.has(up) && whole.has(up); i++) up = whole.get(up);
        if (!storeyed.has(up) && tn(up) !== 'IFCBUILDINGSTOREY') return 'place';
        var s = section(k); if (!s || Number(s.slice(1)) !== layersOf(type)) return 'form';
        if (cls === 'IFCWALL') return straight(k) ? '' : 'form';
        var profile = at(S.argsOf(f, solidOf(k))[0]); var curve = profile >= 0 && tn(profile) === 'IFCARBITRARYCLOSEDPROFILEDEF' ? at(S.argsOf(f, profile)[2]) : -1;
        return curve >= 0 && tn(curve) === 'IFCPOLYLINE' ? '' : 'form';
      };

      var bare = index(untyped); var left = { proxy: 0, fill: 0, several: 0, none: 0, place: 0, form: 0 }; var byClass = new Map();
      bare.forEach(function (k) { byClass.set(plain(tn(k)), { types: new Map(), forms: new Map() }); });
      typeOf.forEach(function (type, e) {
        var cls = plain(tn(e)); var c = byClass.get(cls); if (!c || tn(type) !== cls + 'TYPE') return;
        var x = c.types.get(type); if (!x) { x = { words: {}, sections: {}, kinds: {}, stuff: {} }; c.types.set(type, x); var own = text(args(type)[2]).toLowerCase(); if (own) x.words[own] = 1; var tm = stuff(type); if (tm) x.stuff[tm] = 1; }
        words(e, false).forEach(function (w) { x.words[w] = 1; });
        var s = section(e); if (s) x.sections[s] = 1; var kind = kindOf(e); if (kind) x.kinds[kind] = 1; var m = stuff(e); if (m) x.stuff[m] = 1;
        var h = form(e); if (h) { var l = c.forms.get(h); if (!l) { l = new Set(); c.forms.set(h, l); } l.add(type); }
      });
      var given = new Map();
      bare.forEach(function (k) {
        var cls = plain(tn(k));
        if (/^IFC(BUILDINGELEMENT)?PROXY$/.test(cls)) { left.proxy++; return; }
        if (cls === 'IFCDOOR' || cls === 'IFCWINDOW') { left.fill++; return; }  // their shape is their type's: the core refuses
        var c = byClass.get(cls); var m = stuff(k); var kind = kindOf(k); var mine = words(k, true);
        var fits = function (type) { var x = c.types.get(type); return (!m || !Object.keys(x.stuff).length || x.stuff[m]) && (!kind || !Object.keys(x.kinds).length || x.kinds[kind]); };
        var named = function (type) { var x = c.types.get(type); return mine.some(function (w) { return x.words[w]; }); };
        var h = form(k); var found = Array.from((h && c.forms.get(h)) || []).filter(fits);
        if (found.length > 1 && found.filter(named).length === 1) found = found.filter(named);
        if (!found.length) { var s = section(k); if (s) found = Array.from(c.types.keys()).filter(function (type) { return c.types.get(type).sections[s] && named(type) && fits(type); }); }
        if (found.length !== 1) { left[found.length ? 'several' : 'none']++; return; }
        var stop = held(k, found[0]); if (stop) { left[stop]++; return; }
        var l = given.get(found[0]); if (l) l.push(f.ids[k]); else given.set(found[0], [f.ids[k]]);
      });
      return { storeys: storeys, place: Array.from(tops.values()), lost: lost, left: left,
        types: Array.from(given.entries()).map(function (x) { return { id: f.ids[x[0]], name: text(args(x[0])[2]) || '#' + f.ids[x[0]], type: S.className(tn(x[0])), ids: x[1] }; }) };
    }
    self.IfcStepMends = { answer: answer };
  }

  D.define('data/health-mends', [], () => ({ workerSource: () => '\n' + D.workers.functionSource(dataspatiumHealthMendsWorker) }));
})();
