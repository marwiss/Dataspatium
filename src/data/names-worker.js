// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The worker's part of data/review-memory, in the worker of data/ifc-step: an IFC file from the server, where the review before
 * sharing wrote codes for the people, gets the own model's names back before it takes the model's place.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;

  function dataspatiumNamesWorker() {
    /** A STEP string as bytes would write it: quotes and backslashes doubled, the rest beyond printable ASCII as \X2\…\X0\. */
    function inside(v) {
      var out = '';
      for (var i = 0; i < v.length; i++) {
        var c = v.charCodeAt(i);
        if (c === 39) out += "''"; else if (c === 92) out += '\\\\'; else if (c >= 32 && c <= 126) out += v[i];
        else { var h = c.toString(16).toUpperCase(); while (h.length < 4) h = '0' + h; out += '\\X2\\' + h + '\\X0\\'; }
      }
      return out;
    }
    function written(v) {
      if (typeof v === 'string') return "'" + inside(v) + "'";
      if (Array.isArray(v)) return '(' + v.map(written).join(',') + ')';
      if (v && v.r !== undefined) return '#' + v.r;
      if (v && v.e !== undefined) return '.' + v.e + '.';
      return '$';
    }
    /**
     * `o.people` {code: the own person's STEP id}, `o.ids` the ids whose row is taken by its id alone, `o.strings` {code: value} for
     * the codes elsewhere, `o.leave` the ids left as they are. Only rows the own file has of the same kind are written over.
     * @param {any} f the server's file, scanned @param {any} g the own one
     */
    function restore(f, g, o) {
      var G = self.IfcStepGraph; var enc = new TextEncoder();
      var typeOf = function (x, k) { return x.typeNames[x.types[k]]; };
      var at = function (x, id) { var k = id < x.indexOf.length ? x.indexOf[id] : -1; return k === undefined ? -1 : k; };
      var edits = []; var added = []; var have = {}; var people = 0; var places = 0; var pieces = 0;
      var leave = new Set(o.leave || []); var byId = new Set(o.ids || []); var skip = [];
      /** The own addresses, with the rows that the server's file no longer has; null when an id means something else there. */
      var addressesOf = function (v) {
        if (!Array.isArray(v) || !v.length) return null;
        var rows = [];
        for (var i = 0; i < v.length; i++) {
          var k = v[i] && v[i].r !== undefined ? at(g, v[i].r) : -1; if (k < 0) return null;
          var there = at(f, v[i].r);
          if (there >= 0 ? typeOf(f, there) !== typeOf(g, k) : false) return null;
          if (there < 0 && !have[v[i].r]) rows.push('#' + v[i].r + '=' + typeOf(g, k) + '(' + G.argsOf(g, k).map(written).join(',') + ');\n');
        }
        v.forEach(function (x) { have[x.r] = 1; });
        rows.forEach(function (r) { added.push(r); });
        return written(v);
      };
      for (var k = 0; k < f.count; k++) {
        var type = typeOf(f, k);
        if (type !== 'IFCPERSON' && type !== 'IFCORGANIZATION') continue;
        var id = f.ids[k]; if (leave.has(id)) continue;
        var a = G.argsOf(f, k);
        var own = -1;
        if (type === 'IFCPERSON') {
          if (typeof a[0] === 'string' && a[0] === a[1] && Object.prototype.hasOwnProperty.call(o.people || {}, a[0])) own = at(g, o.people[a[0]]);
          if (own < 0 && byId.has(id)) own = at(g, id);
        } else own = at(g, id);
        if (own < 0 || typeOf(g, own) !== type) continue;
        var b = G.argsOf(g, own);
        var last = type === 'IFCPERSON' ? 7 : 4;
        // An organisation is the same one when its name is; only its addresses can have been taken away.
        if (type === 'IFCORGANIZATION' && (a[1] !== b[1] || (Array.isArray(a[4]) && a[4].length) || !Array.isArray(b[4]) || !b[4].length)) continue;
        var where = addressesOf(b[last]);
        if (type === 'IFCORGANIZATION' && !where) continue;
        var row = [];
        for (var i = 0; i <= last; i++) row.push(i === last ? where || written(a[i]) : type === 'IFCPERSON' && i < 6 ? written(b[i]) : written(a[i]));
        edits.push([f.starts[k], f.ends[k], enc.encode('(' + row.join(',') + ')')]);
        skip.push(id);
        if (type === 'IFCPERSON') people++; else places++;
      }
      // The codes in the header, the addresses, the actors' names and the free text.
      var codes = o.strings || {}; var bytes = f.b; var n = 0;
      if (Object.keys(codes).length) {
        for (var p = 0; p <= bytes.length; p++) {
          var c = p < bytes.length ? bytes[p] : 0;
          if ((c >= 48 && c <= 57) || (c >= 97 && c <= 102)) { n++; continue; }
          if (n === 16) {
            var word = String.fromCharCode.apply(null, bytes.subarray(p - 16, p));
            if (Object.prototype.hasOwnProperty.call(codes, word)) { edits.push([p - 16, p, enc.encode(inside(codes[word]))]); pieces++; }
          }
          n = 0;
        }
      }
      if (added.length) edits.push([f.dataEnd, f.dataEnd, enc.encode(added.join(''))]);
      if (!edits.length) return { bytes: null, people: 0, places: 0, pieces: 0, ids: [] };
      edits.sort(function (x, y) { return x[0] - y[0] || x[1] - y[1]; });
      var parts = []; var pos = 0; var size = 0;
      edits.forEach(function (e) { if (e[0] < pos) return; parts.push(bytes.subarray(pos, e[0]), e[2]); pos = e[1]; });
      parts.push(bytes.subarray(pos));
      parts.forEach(function (x) { size += x.length; });
      var out = new Uint8Array(size); var to = 0;
      parts.forEach(function (x) { out.set(x, to); to += x.length; });
      return { bytes: out.buffer, people: people, places: places, pieces: pieces, ids: skip };
    }
    self.IfcStepNames = { restore: restore };
  }

  D.define('data/names-worker', [], () => ({ workerSource: () => '\n' + D.workers.functionSource(dataspatiumNamesWorker) }));
})();
