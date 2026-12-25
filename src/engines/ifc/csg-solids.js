// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Cylinders, cones and pyramids of CSG solids (P-1975). IFClite 19.0.0 makes nothing of IfcRightCircularCylinder, IfcRightCircularCone
 * and IfcRectangularPyramid, and IfcOpenShell 0.9.0.post1 nothing of the first two: an element that is one is not drawn, and one that has
 * such a solid cut away or joined on is drawn without it, a hole too few, with no word about which. `find` says how each is to be written as a
 * solid the engines do make, with the same shape: a cylinder as an extruded circle, a cone and a pyramid as a body of plane faces, a
 * cone with SIDES of them. `apply` (engines/ifc/far-lines) gives the engine's own copy of the bytes with it, never the file.
 *
 * The code is a named function without outer references but `lines`, far-lines' own, since it runs in the IFC worker.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;

  /** @param {any} lines what dataspatiumFarLines() gives */
  function dataspatiumCsgSolids(lines) {
    'use strict';
    var CHUNK = 8 * 1024 * 1024;
    var CYLINDER = 'IFCRIGHTCIRCULARCYLINDER'; var CONE = 'IFCRIGHTCIRCULARCONE'; var PYRAMID = 'IFCRECTANGULARPYRAMID';
    /** The plane sides a cone is given. */
    var SIDES = 48;
    /** Told from the text alone, since most files have none and are not to be read through. */
    function concerns(bytes) {
      var dec = new TextDecoder('latin1');
      for (var base = 0; base < bytes.length; base += CHUNK) if (/IFCRIGHTCIRCULARC|IFCRECTANGULARPYRAMID/.test(dec.decode(bytes.subarray(base, Math.min(bytes.length, base + CHUNK + 40))))) return true;
      return false;
    }
    /** @param {Uint8Array} bytes @returns {{edits: Array<{from: number, to: number, text: string}>, solids: number}|null} null when nothing is to change */
    function find(bytes) {
      if (!concerns(bytes)) return null;
      var file = lines.read(bytes, [CYLINDER, CONE, PYRAMID, 'IFCCSGSOLID']); if (file.end < 0) return null;
      var line = function (id) { var place = file.at.get(id); if (!place) throw new Error('no #' + id); return lines.line(bytes, place); };
      var ref = function (s) { var m = /^#(\d+)$/.exec(s || ''); if (!m) throw new Error('no reference'); return Number(m[1]); };
      var next = Math.pow(10, String(file.most).length); var added = [];
      var write = function (text) { added.push('#' + next + '=' + text + ';'); return '#' + next++; };
      var num = function (v) { var s = String(Math.round(v * 1e9) / 1e9); if (/e/i.test(s)) s = v.toFixed(9); return s.indexOf('.') < 0 ? s + '.' : s; };
      var size = function (s) { var v = Number(s); if (!(v > 0)) throw new Error('no size'); return v; };
      /** Where a point in a placement lies. */
      var within = function (place) {
        var a = line(ref(place)).args; var of = function (s, other) { return !s || s === '$' ? other : line(ref(s)).args[0].replace(/[()\s]/g, '').split(',').map(Number); };
        var unit = function (v) { var n = Math.hypot(v[0], v[1], v[2]); if (!(n > 0)) throw new Error('no direction'); return v.map(function (x) { return x / n; }); };
        var o = of(a[0], [0, 0, 0]); var z = unit(of(a[1], [0, 0, 1])); var way = of(a[2], z[1] === 0 && z[2] === 0 ? [0, 0, 1] : [1, 0, 0]); var d = way[0] * z[0] + way[1] * z[1] + way[2] * z[2];
        var x = unit(way.map(function (v, k) { return v - d * z[k]; })); var y = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]];
        return function (p) { return [0, 1, 2].map(function (k) { return o[k] + x[k] * p[0] + y[k] * p[1] + z[k] * p[2]; }); };
      };
      /** A base seen from above counterclockwise, and the point over it, as a body of plane faces. */
      var pointed = function (place, base, top) {
        var at = within(place); var point = function (p) { return write('IFCCARTESIANPOINT((' + at(p).map(num).join(',') + '))'); };
        var face = function (loop) { return write('IFCFACE((' + write('IFCFACEOUTERBOUND(' + write('IFCPOLYLOOP((' + loop.join(',') + '))') + ',.T.)') + '))'); };
        var foot = base.map(point); var tip = point(top); var faces = foot.map(function (p, k) { return face([p, foot[(k + 1) % foot.length], tip]); });
        return 'IFCFACETEDBREP(' + write('IFCCLOSEDSHELL((' + faces.concat(face(foot.slice().reverse())).join(',') + '))') + ')';
      };
      var solid = function (l) {
        var a = l.args;
        if (l.name === CYLINDER) { size(a[1]); size(a[2]); return 'IFCEXTRUDEDAREASOLID(' + write('IFCCIRCLEPROFILEDEF(.AREA.,$,' + write('IFCAXIS2PLACEMENT2D(' + write('IFCCARTESIANPOINT((0.,0.))') + ',$)') + ',' + a[2] + ')') + ',' + a[0] + ',' + write('IFCDIRECTION((0.,0.,1.))') + ',' + a[1] + ')'; }
        if (l.name === CONE) { var ring = []; for (var k = 0; k < SIDES; k++) ring.push([size(a[2]) * Math.cos(2 * Math.PI * k / SIDES), size(a[2]) * Math.sin(2 * Math.PI * k / SIDES), 0]); return pointed(a[0], ring, [0, 0, size(a[1])]); }
        var w = size(a[1]); var h = size(a[2]); return pointed(a[0], [[0, 0, 0], [w, 0, 0], [w, h, 0], [0, h, 0]], [w / 2, h / 2, size(a[3])]);
      };
      var edits = []; var made = new Map(); var put = function (id, text) { var place = file.at.get(id); edits.push({ from: place[0], to: place[1], text: '#' + id + '=' + text + ';' }); };
      [CYLINDER, CONE, PYRAMID].forEach(function (name) {
        file.of[name].forEach(function (id) {
          // One that cannot be read stays as it is, and the engine leaves it out.
          var was = added.length; var no = next; try { made.set(id, solid(line(id))); } catch (_e) { added.length = was; next = no; return; }
          put(id, made.get(id));
        });
      });
      if (!made.size) return null;
      // The tree of a CSG solid may be such a solid alone, and an extruded one is none of what a tree may be: the solid itself becomes it.
      file.of.IFCCSGSOLID.forEach(function (id) { var root = ref(line(id).args[0]); if (made.has(root)) put(id, made.get(root)); });
      edits.push({ from: file.end, to: file.end, text: added.join('\n') + '\n' }); edits.sort(function (a, b) { return a.from - b.from; });
      return { edits: edits, solids: made.size };
    }
    return { find: find, apply: lines.apply };
  }

  D.define('engines/ifc/csg-solids', ['engines/ifc/far-lines'], (farLines) => {
    const core = dataspatiumCsgSolids(farLines.core());
    /** The file as IfcOpenShell is to read it: the same bytes, or a copy with those solids written so that it makes them. @param {ArrayBuffer|Uint8Array} bytes */
    const written = (bytes) => { const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes); const found = core.find(b); return found ? core.apply(b, found) : bytes; };
    return { source: dataspatiumCsgSolids.toString(), core, written };
  });
})();
