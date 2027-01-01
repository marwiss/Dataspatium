// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Bodies in a context marked 'Plan' (P-189). Some programs write an element's solid (`'Body'`) in a three-dimensional context whose
 * ContextType is 'Plan'. That breaks their model view, and IFClite (20.0.0 too) leaves out every representation of such a context, so the element
 * disappears; web-ifc and IfcOpenShell draw it. `find` names the places in a file where that happens, and `apply` changes them in
 * the engine's own copy of the bytes, never in the file: the context's type no longer reads 'Plan'. The changes keep every byte
 * offset. An element that also has a body in an ordinary context keeps that one and is not drawn twice. A two-dimensional 'Plan'
 * context, and one without bodies, is left as it is.
 *
 * `withBody` answers which of the elements the engine made nothing of have a body in the file, so that the view can say that they
 * are missing from it.
 *
 * `styled` finds the elements whose body has a style of its own, for walls the engine draws by their layers' colours.
 *
 * The code is a named function without outer references, since it runs in the IFC worker (engines/ifc puts its source first).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;

  function dataspatiumPlanBodies() {
    'use strict';
    /** The file is read as text this many bytes at a time; an entity longer than OVERLAP at a seam is read from the bytes. */
    var CHUNK = 8 * 1024 * 1024;
    var OVERLAP = 64;
    // Representation types that are solids or surfaces (IFC4X3's IfcShapeRepresentation, table B), and mapped ones.
    var SOLID = /^(Body|SweptSolid|Brep|CSG|Clipping|Tessellation|MappedRepresentation|SolidModel|Surface|SurfaceModel|SurfaceOrSolidModel|Surface3D|AdvancedSurface|SectionedSurface|AdvancedSweptSolid|AdvancedBrep)$/i;

    function decoder() { return new TextDecoder('latin1'); }
    function text(dec, bytes, from, to) { return dec.decode(bytes.subarray(from, Math.min(bytes.length, to))); }
    /**
     * Calls `onEntity(id, name, args, at)` for each entity whose name starts with `word`: `args` the text from its opening
     * parenthesis on (at least `reach` bytes when the file has them) and `at` the byte that parenthesis is.
     */
    function each(bytes, word, reach, onEntity) {
      var dec = decoder();
      for (var base = 0; base < bytes.length; base += CHUNK) {
        var s = text(dec, bytes, base, base + CHUNK + OVERLAP);
        for (var i = s.indexOf(word); i >= 0 && i < CHUNK; i = s.indexOf(word, i + 1)) {
          var before = i >= OVERLAP ? s.slice(i - OVERLAP, i) : text(dec, bytes, Math.max(0, base + i - OVERLAP), base + i);
          var id = /#(\d+)\s*=\s*$/.exec(before);
          if (!id) continue;
          var here = i + reach + OVERLAP <= s.length ? s.slice(i, i + reach + OVERLAP) : text(dec, bytes, base + i, base + i + reach + OVERLAP);
          var name = /^([A-Z0-9_]+)\s*\(/.exec(here);
          if (!name) continue;
          onEntity(Number(id[1]), name[1], here.slice(name[0].length - 1), base + i + name[0].length - 1);
        }
      }
    }
    /**
     * The places to change: `contexts` holds the byte of each 'Plan' (its first quote), `spare` the byte of the 'Body' of each
     * representation that must stay out because its element has another body; `bodies` counts the representations taken in.
     * @param {Uint8Array} bytes @returns {{contexts: number[], spare: number[], bodies: number}|null} null when nothing is to change
     */
    function find(bytes) {
      var S = "\\s*"; var ANY = "(?:\\$|\\*|'(?:[^']|'')*')";
      var CONTEXT = new RegExp('^\\(' + S + ANY + S + ',' + S + "('(?:[^']|'')*')" + S + ',' + S + '(\\d+|\\*|\\$)');
      var SUB = new RegExp('^\\(' + S + ANY + S + ',' + S + "('(?:[^']|'')*'|\\$)" + '(?:' + S + ',' + S + '\\*){4}' + S + ',' + S + '#(\\d+)');
      var isPlan = function (quoted) { return /^'\s*plan\s*'$/i.test(quoted); };
      /** Contexts IFClite calls flat, by id: the places of their own 'Plan' and, for a subcontext, its parent. */
      var plan = new Map(); var flat = new Set(); var subs = [];
      each(bytes, 'IFCGEOMETRICREPRESENTATION', 600, function (id, name, args, at) {
        var m;
        if (name === 'IFCGEOMETRICREPRESENTATIONCONTEXT') {
          m = CONTEXT.exec(args);
          if (!m) return;
          if (m[2] === '2') flat.add(id);
          else if (isPlan(m[1])) plan.set(id, [at + args.indexOf(m[1], args.indexOf(','))]);
        } else if (name === 'IFCGEOMETRICREPRESENTATIONSUBCONTEXT') {
          m = SUB.exec(args);
          if (m) subs.push({ id: id, parent: Number(m[2]), at: isPlan(m[1]) ? at + args.indexOf(m[1], args.indexOf(',')) : -1 });
        }
      });
      subs.forEach(function (c) {
        if (flat.has(c.parent)) { flat.add(c.id); return; }
        var places = (plan.get(c.parent) || []).concat(c.at >= 0 ? [c.at] : []);
        if (places.length) plan.set(c.id, places);
      });
      if (!plan.size) return null;

      var REP = new RegExp('^\\(' + S + '#(\\d+)' + S + ',' + S + "'\\s*body\\s*'" + S + ',' + S + "(?:'((?:[^']|'')*)'|\\$)", 'i');
      /** The bodies in those contexts and in the others, by representation: the byte of 'Body', or 0 for an ordinary one. */
      var inPlan = new Map(); var used = new Set(); var ordinary = new Set();
      each(bytes, 'IFCSHAPEREPRESENTATION', 200, function (id, _name, args, at) {
        var m = REP.exec(args);
        if (!m || (m[2] !== undefined && !SOLID.test(m[2].trim()))) return;
        var context = Number(m[1]);
        if (plan.has(context)) { inPlan.set(id, at + args.indexOf("'")); used.add(context); } else if (!flat.has(context)) ordinary.add(id);
      });
      if (!inPlan.size) return null;

      var spare = new Set();
      if (ordinary.size) {
        each(bytes, 'IFCPRODUCTDEFINITIONSHAPE', 200, function (_id, _name, args, at) {
          var end = args.indexOf(';');
          // A long list of representations goes past what was read.
          if (end < 0) end = (args = text(decoder(), bytes, at, at + 65536)).indexOf(';');
          var list = /\(([\s#\d,]*)\)\s*\)$/.exec(args.slice(0, end < 0 ? args.length : end).trim());
          if (!list) return;
          var ids = (list[1].match(/\d+/g) || []).map(Number);
          if (ids.some(function (r) { return ordinary.has(r); })) ids.forEach(function (r) { if (inPlan.has(r)) spare.add(r); });
        });
      }
      if (spare.size === inPlan.size) return null;
      var contexts = new Set();
      used.forEach(function (c) { plan.get(c).forEach(function (p) { contexts.add(p); }); });
      return { contexts: Array.from(contexts), spare: Array.from(spare).map(function (r) { return inPlan.get(r); }), bodies: inPlan.size - spare.size };
    }
    /** Changes the places `find` gave in `bytes`, each to letters of the same number. */
    function apply(bytes, found) {
      if (!found) return;
      // The first letter: 'Plan' becomes 'Xlan', a context type the engine takes for a solid one.
      found.contexts.forEach(function (at) { var i = at + 1; while (bytes[i] === 32) i++; bytes[i] = 88; });
      // 'Body' becomes 'Box ', the identifier of a bounding box, which no engine draws.
      found.spare.forEach(function (at) { var i = at + 1; while (bytes[i] === 32) i++; bytes[i + 2] = 120; bytes[i + 3] = 32; });
    }
    /**
     * Those of the elements whose representations include a solid or a surface (an identifier 'Body', or none).
     * @param {Uint8Array} bytes @param {number[]} jobs flat: id, first byte, last byte @returns {number[]} their ids
     */
    function withBody(bytes, jobs) {
      var bodies = bodiesOf(bytes, jobs, function () { return true; }); var out = [];
      bodies.forEach(function (_got, id) { out.push(id); });
      return out;
    }
    /**
     * The first item with a style of its own in each element's bodies. @param {Uint8Array} bytes @param {number[]} jobs flat: id, first byte, last byte
     * @param {Set<number>} items the ids that have a style @returns {Map<number, number>} the item by element
     */
    function styled(bytes, jobs, items) {
      return bodiesOf(bytes, jobs, function (list) { return list.find(function (r) { return items.has(r); }); });
    }
    /** What `pick` says of the items of each element's first body it says something of. */
    function bodiesOf(bytes, jobs, pick) {
      var out = new Map(); if (!jobs.length) return out;
      var dec = decoder(); var refs = new Map(); var shapes = new Map(); var bodies = new Map();
      var numbers = function (s) { return (s.match(/#\d+/g) || []).map(function (r) { return Number(r.slice(1)); }); };
      for (var j = 0; j < jobs.length; j += 3) refs.set(jobs[j], numbers(text(dec, bytes, jobs[j + 1], jobs[j + 2]).replace(/^[^(]*/, '').replace(/'(?:[^']|'')*'/g, '')));
      var asked = new Set(); refs.forEach(function (list) { list.forEach(function (r) { asked.add(r); }); });
      each(bytes, 'IFCPRODUCTDEFINITIONSHAPE', 200, function (id, _name, args, at) {
        if (!asked.has(id)) return;
        var s = args.replace(/'(?:[^']|'')*'/g, ''); var end = s.indexOf(';');
        if (end < 0) { s = text(dec, bytes, at, at + 65536).replace(/'(?:[^']|'')*'/g, ''); end = s.indexOf(';'); }
        shapes.set(id, numbers(end < 0 ? s : s.slice(0, end)));
      });
      if (!shapes.size) return out;
      var wanted = new Set(); shapes.forEach(function (list) { list.forEach(function (r) { wanted.add(r); }); });
      each(bytes, 'IFCSHAPEREPRESENTATION', 200, function (id, _name, args, at) {
        var m = wanted.has(id) && /^\(\s*(?:#\d+|\$)\s*,\s*(?:'([^']*)'|\$)\s*,\s*(?:'([^']*)'|\$)/.exec(args);
        if (m && (!m[1] || /^\s*body\s*$/i.test(m[1])) && (m[1] || m[2]) && (!m[2] || SOLID.test(m[2].trim()))) {
          var end = args.indexOf(';'); var s = end < 0 ? text(dec, bytes, at, at + 65536) : args; if (end < 0) end = s.indexOf(';');
          var got = pick(numbers(s.slice(m[0].length, end < 0 ? s.length : end)));
          if (got !== undefined) bodies.set(id, got);
        }
      });
      refs.forEach(function (list, id) {
        list.some(function (r) { return (shapes.get(r) || []).some(function (b) { if (!bodies.has(b)) return false; out.set(id, bodies.get(b)); return true; }); });
      });
      return out;
    }
    return { find: find, apply: apply, withBody: withBody, styled: styled };
  }

  D.define('engines/ifc/plan-bodies', [], () => ({ source: dataspatiumPlanBodies.toString(), core: dataspatiumPlanBodies }));
})();
