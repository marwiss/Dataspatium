// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * IFC5 files (IFCX, `ifcx_alpha`) as a graph: the one place that knows the format of a file, since it is a draft and changes (P-799).
 *
 * A file is JSON: a `header`, `imports`, `schemas` and `data`, a list of entries that each say something about a `path`: its `children`
 * and what it `inherits` (name to path) and its `attributes` (key to value). The files are the layers of one model, weakest first, a
 * file after those it imports. A later value for the same path and name wins and `null` takes one away; each such saying is kept
 * as an opinion. An import that is none of the files is counted, never fetched. The rules of composition are IFC-DB's (ifc_db/ifcx.py,
 * commit 42a4c5e), the reference for what comes out.
 *
 * Each path is a node, labelled with its IFC class; its children, what it inherits and its `{"ref": path}` values are the edges CHILD,
 * INHERITS and REF. A value whose text is long (a mesh) stands in the node as its size, so that a query never reads it.
 *
 * What is sent when a layer is changed (P-854) is read here too: a JSON text of the form `dataregium-ifcx-change/1`, whose part `ifcx` is
 * written as a file is and holds only what is changed. The graph of a version is built from the words that hold then, which the store
 * looks up (session().graph).
 *
 * The shapes (P-803) are the triangle meshes as they stand in the graph, moved by the transforms above them, as a binary glTF that the
 * 3D view of the models draws: nothing is made into IFC 4.3 on the way.
 *
 * All of it runs in a worker, which keeps the result and hands it out in parts, so that the page is never held up.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;

  /** Runs in the worker: {read: ArrayBuffer[], names, sums} answers with the facts (and the files' SHA-256 when asked for), {rows: table, from} with the next part of a table; {change}, {chain}, {words} and {build}: see session(). */
  function dataspatiumIfcxGraph() {
    'use strict';
    var MAX_BYTES = 256 * 1024 * 1024; var MAX_DEPTH = 32; var LARGE = 4096; var PART_ROWS = 5000; var PART_TEXT = 4 * 1024 * 1024;
    var FORM = 'dataregium-ifcx-change/1'; var PARTS = ['children', 'inherits', 'attributes']; var KNOWN = ['ifcx_alpha'];
    var LABEL = /^Ifc[A-Za-z0-9_]+$/;
    var layers = []; var objects = new Map(); var opinions = []; var conflicts = []; var warnings = []; var nodes = []; var edges = []; var large = []; var largeOf = new Map();

    function fail(code, params) { var e = /** @type {any} */ (new Error(code)); e.code = code; e.params = params || {}; return e; }
    function isObject(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
    /** How deep objects and lists nest, counted no further than one past the limit. */
    function deepest(value) {
      var depth = 0; var level = [value];
      while (level.length && depth <= MAX_DEPTH) {
        depth += 1;
        var next = [];
        for (var i = 0; i < level.length; i++) { var list = Object.values(level[i]); for (var j = 0; j < list.length; j++) if (list[j] && typeof list[j] === 'object') next.push(list[j]); }
        level = next;
      }
      return depth;
    }
    function readLayer(bytes, name) {
      if (bytes.byteLength > MAX_BYTES) throw fail('size', { file: name });
      var doc;
      try { doc = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(new Uint8Array(bytes))); } catch (err) { throw fail('json', { file: name, message: String(err && err.message || err).slice(0, 200) }); }
      if (!isObject(doc) || !Array.isArray(doc.data)) throw fail('data', { file: name });
      if (deepest(doc) > MAX_DEPTH) throw fail('depth', { file: name, max: MAX_DEPTH });
      var out = { name: name, bytes: bytes, header: doc.header === undefined ? {} : doc.header, imports: doc.imports === undefined ? [] : doc.imports, schemas: doc.schemas === undefined ? {} : doc.schemas, data: doc.data };
      var wrong = function (where) { return fail('entry', { file: name, where: String(where).slice(0, 80) }); };
      if (!isObject(out.header)) throw wrong('header');
      if (!isObject(out.schemas)) throw wrong('schemas');
      if (!Array.isArray(out.imports) || !out.imports.every(function (x) { return isObject(x) && typeof x.uri === 'string'; })) throw wrong('imports');
      out.data.forEach(function (entry, i) {
        if (!isObject(entry) || typeof entry.path !== 'string') throw wrong('data[' + i + ']');
        PARTS.forEach(function (part) {
          var v = entry[part];
          if (v === undefined || v === null) return;
          if (!isObject(v)) throw wrong(entry.path + ' ' + part);
          if (part !== 'attributes' && !Object.values(v).every(function (x) { return x === null || typeof x === 'string'; })) throw wrong(entry.path + ' ' + part);
        });
      });
      return out;
    }
    /** The same JSON whatever the order of the keys. */
    function same(a, b) {
      if (a === b) return true;
      if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every(function (x, i) { return same(x, b[i]); });
      if (!isObject(a) || !isObject(b)) return false;
      var keys = Object.keys(a);
      return keys.length === Object.keys(b).length && keys.every(function (k) { return Object.prototype.hasOwnProperty.call(b, k) && same(a[k], b[k]); });
    }
    /** Whether a value that JavaScript reads alike has a number in it, which JSON may still write in two ways (1 and 1.0). */
    function hasNumber(value) { return typeof value === 'number' || (!!value && typeof value === 'object' && Object.values(value).some(hasNumber)); }
    /** A layer read once more, with how each number is written; null in a browser that does not say. Made only when two layers say the same number. */
    function writtenOf(layer) {
      if (layer.written !== undefined) return layer.written;
      var texts = new Map(); var known = false;
      var data = JSON.parse(new TextDecoder().decode(new Uint8Array(layer.bytes)), /** @type {any} */ (function (key, value, context) {
        if (typeof value === 'number' && context && context.source) { known = true; var m = texts.get(this); if (!m) { m = new Map(); texts.set(this, m); } m.set(key, context.source); }
        return value;
      })).data;
      layer.written = known ? { data: data, texts: texts } : null;
      return layer.written;
    }
    /** The same number as JSON has it: an integer is no decimal number, and integers are compared digit by digit. */
    function sameNumber(a, b) {
      var whole = /^-?\d+$/;
      return whole.test(a) !== whole.test(b) ? false : whole.test(a) ? BigInt(a) === BigInt(b) : Object.is(Number(a), Number(b));
    }
    function sameWritten(a, inA, keyA, b, inB, keyB) {
      var x = inA[keyA]; var y = inB[keyB];
      if (typeof x === 'number') return typeof y === 'number' && sameNumber(a.texts.get(inA).get(keyA), b.texts.get(inB).get(keyB));
      if (!x || typeof x !== 'object') return x === y;
      return Object.keys(x).every(function (k) { return sameWritten(a, x, k, b, y, k); });
    }
    /** Whether two sayings, each with where it stands, are the same JSON. */
    function agree(a, b) {
      if (!same(a.value, b.value)) return false;
      if (!hasNumber(a.value)) return true;
      var x = writtenOf(a.layer); var y = writtenOf(b.layer);
      return !x || !y || sameWritten(x, x.data[a.entry][a.part], a.name, y, y.data[b.entry][b.part], b.name);
    }
    /** What a layer goes by: its header's id, else its file name. */
    function idOf(layer) { return layer.header.id === undefined ? layer.name : String(layer.header.id); }
    /** The layers in the order they count, weakest first: as given, but each after those it imports. */
    function order(given) {
      var answers = new Map();
      given.forEach(function (x, i) { [idOf(x), x.name].forEach(function (key) { if (!answers.has(key)) answers.set(key, i); }); });
      var answer = function (uri) { return answers.has(uri) ? answers.get(uri) : answers.get(uri.slice(uri.lastIndexOf('/') + 1)); };
      var done = []; var visiting = new Set();
      var visit = function (i) {
        if (done.indexOf(i) >= 0) return;
        if (visiting.has(i)) throw fail('circle', { file: given[i].name });
        visiting.add(i);
        given[i].imports.forEach(function (x) { var hit = answer(x.uri); if (hit !== undefined) visit(hit); });
        done.push(i);
      };
      given.forEach(function (_x, i) { visit(i); });
      return { list: done.map(function (i) { given[i].at = i; return given[i]; }), answer: answer };
    }
    /** The number of a long value among the large ones, or 0; `text` is its JSON. */
    function largeNumber(value) {
      if (value === null || (typeof value !== 'object' && typeof value !== 'string')) return 0;
      if (largeOf.has(value)) return largeOf.get(value);
      if (typeof value === 'string' && value.length <= LARGE) return 0;
      var text = JSON.stringify(value);
      if (text.length <= LARGE) return 0;
      large.push({ value: value, size: text.length }); largeOf.set(value, large.length);
      return large.length;
    }
    function compose(given) {
      var ordered = order(given); var schemas = new Map(); var missing = new Set();
      layers = ordered.list;
      layers.forEach(function (layer, nr) {
        var id = idOf(layer);
        if (KNOWN.indexOf(layer.header.ifcxVersion) < 0) warnings.push({ kind: 'version', layer: id, version: String(layer.header.ifcxVersion === undefined ? '' : layer.header.ifcxVersion) });
        layer.imports.forEach(function (x) {
          var key = JSON.stringify(x);
          if (ordered.answer(x.uri) !== undefined || missing.has(key)) return;
          missing.add(key); warnings.push({ kind: 'import_unavailable', uri: x.uri, layer: id });
        });
        Object.keys(layer.schemas).forEach(function (key) {
          if (schemas.has(key) && !same(schemas.get(key), layer.schemas[key])) warnings.push({ kind: 'schema_override', key: key, layer: id });
          schemas.set(key, layer.schemas[key]);
        });
        layer.data.forEach(function (entry, at) {
          var found = objects.get(entry.path); var said = 0;
          if (!found) { found = { children: new Map(), inherits: new Map(), attributes: new Map() }; objects.set(entry.path, found); }
          PARTS.forEach(function (part) {
            var words = entry[part] || {};
            Object.keys(words).forEach(function (key) {
              var value = words[key]; var into = found[part];
              said += 1;
              opinions.push([nr, entry.path, part, key, value]);
              var saying = { value: value, layer: layer, entry: at, part: part, name: key };
              if (into.has(key) && !agree(into.get(key), saying)) conflicts.push([entry.path, part, key, id]);
              if (value === null) into.delete(key); else into.set(key, saying);
            });
          });
          // A path that is only named is still a node.
          if (!said) opinions.push([nr, entry.path, '', '', null]);
        });
        layer.entries = layer.data.length; layer.data = null;
      });
      layers.forEach(function (layer) { layer.bytes = null; layer.written = null; });
      // From here on only the values count.
      objects.forEach(function (o) { PARTS.forEach(function (part) { o[part].forEach(function (x, key) { o[part].set(key, x.value); }); }); });
    }
    /** The references inside a value, each with where it stands: `key.part[0]`. */
    function refs(value, trail, out) {
      if (Array.isArray(value)) { value.forEach(function (x, i) { if (x && typeof x === 'object') refs(x, trail + '[' + i + ']', out); }); } else if (isObject(value)) {
        var keys = Object.keys(value);
        if (keys.length === 1 && keys[0] === 'ref' && typeof value.ref === 'string') out.push([trail, value.ref]);
        else keys.forEach(function (k) { refs(value[k], trail + '.' + k, out); });
      }
    }
    /** What the words held point at beyond themselves. */
    function points() {
      var out = new Set(); var on = function (to) { if (!objects.has(to)) out.add(to); };
      objects.forEach(function (o) { o.children.forEach(on); o.inherits.forEach(on); o.attributes.forEach(function (v, key) { var found = []; refs(v, key, found); found.forEach(function (r) { on(r[1]); }); }); });
      return Array.from(out);
    }
    /** `beside`: only a part of the model is held, and these other objects are there; a node without a name of its own then has none. */
    function build(beside) {
      var others = new Set(beside || []); var isThere = function (path) { return objects.has(path) || others.has(path); };
      var called = new Map(); var ids = new Set(); var stubs = [];
      var edge = function (type, from, to, name) {
        var id = from + ' ' + type + ' ' + name;
        for (var n = 2; ids.has(id); n++) id = from + ' ' + type + ' ' + name + ' ' + n;
        ids.add(id); edges.push([id, from, to, type, JSON.stringify({ name: name })]);
      };
      objects.forEach(function (o, path) {
        o.children.forEach(function (to, name) { edge('CHILD', path, to, name); if (!called.has(to)) called.set(to, name); });
        o.inherits.forEach(function (to, name) { edge('INHERITS', path, to, name); });
        [o.children, o.inherits].forEach(function (m) { m.forEach(function (to) { if (!isThere(to)) stubs.push(to); }); });
        o.attributes.forEach(function (value, key) {
          var found = []; refs(value, key, found);
          found.forEach(function (r) { if (isThere(r[1])) edge('REF', path, r[1], r[0]); });
        });
      });
      objects.forEach(function (o, path) {
        var cls = o.attributes.get('bsi::ifc::class'); var code = isObject(cls) ? cls.code : null;
        var name = o.attributes.get('bsi::ifc::prop::Name');
        nodes.push([path, typeof code === 'string' && LABEL.test(code) ? code : null, (typeof name === 'string' && name) || (beside ? null : called.get(path) || path), o.attributes]);
      });
      Array.from(new Set(stubs)).sort().forEach(function (path) { nodes.push([path, null, called.get(path) || path, new Map([['#stub', true]])]); });
    }
    function counted(rows, at) {
      var m = new Map();
      rows.forEach(function (r) { var k = r[at] || ''; m.set(k, (m.get(k) || 0) + 1); });
      return Array.from(m).map(function (x) { return { name: x[0], count: x[1] }; }).sort(function (a, b) { return b.count - a.count || a.name.localeCompare(b.name); });
    }
    /** SHA-256 (FIPS 180-4) for a page without crypto.subtle, which one over plain http is. */
    function sha256(bytes) {
      var K = []; var H = []; var n = 2;
      var frac = function (x) { return Math.floor((x - Math.floor(x)) * 4294967296) | 0; };
      for (; K.length < 64; n++) {
        var prime = true;
        for (var d = 2; d * d <= n; d++) if (n % d === 0) { prime = false; break; }
        if (prime) { if (H.length < 8) H.push(frac(Math.sqrt(n))); K.push(frac(Math.cbrt(n))); }
      }
      var size = bytes.length; var padded = new Uint8Array(((size + 8) >> 6) * 64 + 64);
      padded.set(bytes); padded[size] = 0x80;
      var view = new DataView(padded.buffer); view.setUint32(padded.length - 8, Math.floor(size / 536870912)); view.setUint32(padded.length - 4, (size * 8) >>> 0);
      var w = new Int32Array(64); var rot = function (x, by) { return (x >>> by) | (x << (32 - by)); };
      for (var at = 0; at < padded.length; at += 64) {
        for (var i = 0; i < 64; i++) {
          if (i < 16) w[i] = view.getInt32(at + i * 4);
          else w[i] = (w[i - 16] + (rot(w[i - 15], 7) ^ rot(w[i - 15], 18) ^ (w[i - 15] >>> 3)) + w[i - 7] + (rot(w[i - 2], 17) ^ rot(w[i - 2], 19) ^ (w[i - 2] >>> 10))) | 0;
        }
        var s = H.slice();
        for (var j = 0; j < 64; j++) {
          var a = (s[7] + (rot(s[4], 6) ^ rot(s[4], 11) ^ rot(s[4], 25)) + ((s[4] & s[5]) ^ (~s[4] & s[6])) + K[j] + w[j]) | 0;
          var b = ((rot(s[0], 2) ^ rot(s[0], 13) ^ rot(s[0], 22)) + ((s[0] & s[1]) ^ (s[0] & s[2]) ^ (s[1] & s[2]))) | 0;
          s = [(a + b) | 0, s[0], s[1], s[2], (s[3] + a) | 0, s[4], s[5], s[6]];
        }
        H = H.map(function (x, k) { return (x + s[k]) | 0; });
      }
      return H.map(function (x) { return (x >>> 0).toString(16).padStart(8, '0'); }).join('');
    }
    var sumOf = function (text) { return sha256(new TextEncoder().encode(text)); };
    /** The versions' chain: each one is the sum of the one before it and the change's own. */
    function chain(ids, before) { return ids.map(function (id) { before = sumOf((before || '0'.repeat(64)) + '\n' + id + '\n'); return before; }); }
    /**
     * What a JSON parser says nothing of (P-811): a name that stands twice in one object (the last one would win), NaN and Infinity, a number
     * too great to be one, and nesting past the limit. Goes over the text without recursion, before it is parsed; whether it is JSON at all
     * the parser says. The place is told as `ifcx.data[3].attributes.name`.
     */
    function tryText(text) {
      var stack = []; var i = 0; var n = text.length;
      var where = function () { return stack.map(function (s) { return s.names ? (s.name === null ? '' : '.' + s.name) : '[' + s.at + ']'; }).join('').replace(/^\./, ''); };
      var wrong = function (key) { return fail(key, { where: where().slice(0, 160), field: where().slice(0, 160), max: MAX_DEPTH }); };
      var word = /[-+A-Za-z0-9.]+/y;
      while (i < n) {
        var c = text[i]; var top = stack[stack.length - 1];
        if (c === '"') {
          var end = i + 1;
          for (;;) { end = text.indexOf('"', end); if (end < 0) return; var back = 0; while (text[end - 1 - back] === '\\') back += 1; if (back % 2 === 0) break; end += 1; }
          if (top && top.key) {
            var name = text.slice(i + 1, end);
            if (name.indexOf('\\') >= 0) { try { name = JSON.parse('"' + name + '"'); } catch (err) { return; } }
            top.name = name; top.key = false;
            if (top.names.has(name)) throw wrong('twice');
            top.names.add(name);
          }
          i = end + 1;
        } else if (c === '{' || c === '[') {
          stack.push(c === '{' ? { names: new Set(), name: null, key: true } : { at: 0 });
          if (stack.length > MAX_DEPTH) throw wrong('nested');
          i += 1;
        } else if (c === '}' || c === ']') { stack.pop(); i += 1; } else if (c === ',') {
          if (top && top.names) { top.key = true; top.name = null; } else if (top) top.at += 1;
          i += 1;
        } else {
          word.lastIndex = i; var found = word.exec(text);
          if (!found) { i += 1; continue; }
          var said = found[0]; i += said.length;
          if (/^[-+]?(NaN|Infinity)$/.test(said) || (/^-?\d/.test(said) && (said.length > 300 || /[eE]/.test(said)) && !isFinite(Number(said)))) throw wrong('number');
        }
      }
    }
    /** A change as it was sent, tried by its form alone: what it says is a list of words, `[path, part, name, kind, value, large]` with the values as JSON. */
    function readChange(bytes, name) {
      if (bytes.byteLength > MAX_BYTES) throw fail('size', { file: name });
      var doc; var text; var words = []; var seen = new Set();
      try { text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(new Uint8Array(bytes)); tryText(text); doc = JSON.parse(text); } catch (err) { throw err && err.params ? err : fail('json', { file: name, message: String(err && err.message || err).slice(0, 200) }); }
      var wrong = function (where) { var at = String(where).slice(0, 160); return fail('change', { where: at || '–', field: at }); };
      var fields = function (x, where, may) { if (!isObject(x)) throw wrong(where); Object.keys(x).forEach(function (k) { if (may.indexOf(k) < 0) throw wrong((where ? where + '.' : '') + k); }); };
      if (!isObject(doc) || doc.form !== FORM) throw fail('form', { form: String(isObject(doc) && doc.form || '–').slice(0, 80), known: FORM, field: 'form' });
      fields(doc, '', ['form', 'layer', 'base', 'ifcx', 'withdraw', 'provenance']);
      if (typeof doc.layer !== 'string' || !doc.layer) throw wrong('layer');
      fields(doc.base, 'base', ['version', 'chain']);
      if (!Number.isInteger(doc.base.version) || doc.base.version < 1) throw wrong('base.version');
      if (typeof doc.base.chain !== 'string' || !/^[0-9a-f]{64}$/.test(doc.base.chain)) throw wrong('base.chain');
      if (doc.provenance !== undefined && doc.provenance !== null) fields(doc.provenance, 'provenance', ['tool', 'ai_model']);
      fields(doc.ifcx, 'ifcx', ['header', 'imports', 'schemas', 'data']);
      var header = doc.ifcx.header; var data = doc.ifcx.data;
      if (!isObject(header) || KNOWN.indexOf(header.ifcxVersion) < 0) throw wrong('ifcx.header');
      // The author is an id, never a name or an address.
      if (typeof header.author !== 'string' || !/^[^\s@]{1,100}$/.test(header.author)) throw wrong('ifcx.header.author');
      if (doc.ifcx.imports !== undefined && !(Array.isArray(doc.ifcx.imports) && !doc.ifcx.imports.length)) throw wrong('ifcx.imports');
      if (doc.ifcx.schemas !== undefined && !isObject(doc.ifcx.schemas)) throw wrong('ifcx.schemas');
      if (!Array.isArray(data)) throw wrong('ifcx.data');
      if (doc.withdraw !== undefined && !Array.isArray(doc.withdraw)) throw wrong('withdraw');
      // A path by way of a part's name (`wall/Window`) stops being right when somebody renames the part.
      var isPath = function (v) { return typeof v === 'string' && v.length > 0 && v.length <= 1024 && v.indexOf('/') < 0; };
      var say = function (path, part, key, kind, value, where) {
        var id = JSON.stringify([path, part, key]);
        if (seen.has(id)) throw wrong(where);
        seen.add(id);
        var json = kind === 'value' ? JSON.stringify(value) : null; var long = !!json && json.length > LARGE;
        words.push([path, part, key, kind, long ? null : json, long ? json : null]);
      };
      data.forEach(function (entry, i) {
        var here = 'ifcx.data[' + i + ']';
        fields(entry, here, ['path'].concat(PARTS));
        if (!isPath(entry.path)) throw wrong(here + '.path');
        var said = words.length;
        PARTS.forEach(function (part) {
          var v = entry[part];
          if (v === undefined || v === null) return;
          if (!isObject(v)) throw wrong(here + '.' + part);
          Object.keys(v).forEach(function (key) {
            if (part !== 'attributes' && v[key] !== null && !isPath(v[key])) throw wrong(here + '.' + part + '.' + key);
            say(entry.path, part, key, v[key] === null ? 'delete' : 'value', v[key], here + '.' + part + '.' + key);
          });
        });
        // An object that is only named is there all the same.
        if (words.length === said) words.push([entry.path, '', '', null, null, null]);
      });
      (doc.withdraw || []).forEach(function (x, i) {
        fields(x, 'withdraw[' + i + ']', ['path', 'part', 'name']);
        if (!isPath(x.path) || PARTS.indexOf(x.part) < 0 || typeof x.name !== 'string') throw wrong('withdraw[' + i + ']');
        say(x.path, x.part, x.name, 'none', undefined, 'withdraw[' + i + ']');
      });
      if (!words.length) throw wrong('ifcx.data');
      return { sum: sha256(new Uint8Array(bytes)), layer: doc.layer, base: doc.base, author: header.author, time: typeof header.timestamp === 'string' ? header.timestamp : null, header: header, schemas: doc.ifcx.schemas || {}, entries: data.length + (doc.withdraw || []).length, words: words };
    }
    /** The words that hold in a version, part by part: `[path, part, name, value, size]`; one without a part names an object, and the size -1 is one taken away. */
    function hold(rows) {
      rows.forEach(function (r) {
        var found = objects.get(r[0]);
        if (!found) { found = { children: new Map(), inherits: new Map(), attributes: new Map(), gone: [] }; objects.set(r[0], found); }
        // A word that takes away counts where something is inherited (shape).
        if (r[1] && r[4] === -1) found.gone.push([r[1], r[2]]);
        else if (r[1]) found[r[1]].set(r[2], r[3] === null ? { size: r[4] } : JSON.parse(r[3]));
      });
      return true;
    }
    var CLASS = 'bsi::ifc::class'; var MESH = 'usd::usdgeom::mesh'; var MOVE = 'usd::xformop'; var SEEN = 'usd::usdgeom::visibility'; var PAINT = 'bsi::ifc::presentation::diffuseColor'; var OPACITY = 'bsi::ifc::presentation::opacity';
    /** Classes whose own shape is not drawn, as in the models' 3D view: what is cut away, the rooms, and a type away from its occurrences. */
    var UNSEEN = /^Ifc(Opening(Element|StandardCase)|VoidingFeature|Space|SpatialZone)$|Type$/;
    var ONE = [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]];
    var isNumber = function (v) { return typeof v === 'number' && isFinite(v); };
    /** What holds of a path with what it inherits: the same rule as resolve() below, for the attributes a shape needs. */
    function whole(at, trail, known) {
      if (known.has(at)) return known.get(at);
      if (trail.indexOf(at) >= 0) throw fail('inherits', { path: trail.slice(trail.indexOf(at)).concat(at).join(' → ') });
      var way = trail.concat(at); var out = { attributes: new Map(), children: new Map() };
      var under = function (target) { var x = whole(target, way, known); x.attributes.forEach(function (v, k) { out.attributes.set(k, v); }); x.children.forEach(function (v, k) { out.children.set(k, v); }); };
      var slash = at.lastIndexOf('/');
      if (slash > 0) { var part = whole(at.slice(0, slash), way, known).children.get(at.slice(slash + 1)); if (part && part !== at) under(part); }
      var own = objects.get(at);
      if (own) {
        own.inherits.forEach(function (target) { under(target); });
        own.attributes.forEach(function (v, k) { out.attributes.set(k, v); }); own.children.forEach(function (v, k) { out.children.set(k, v); });
        own.gone.forEach(function (g) { out[g[0]].delete(g[1]); });
      }
      known.set(at, out);
      return out;
    }
    /**
     * The shapes as a binary glTF, a node for each element, and the elements: `[number, path, class, the number of the one above]`. The
     * rooms stand apart, for the view to show when they are asked for: `rooms`, each with its corners in the model's axes and triangles.
     */
    function shape() {
      var known = new Map(); var hung = new Set(); var under = new Set(); var MOST = 2000000; var steps = 0;
      objects.forEach(function (o, path) {
        for (var i = path.indexOf('/'); i > 0; i = path.indexOf('/', i + 1)) hung.add(path.slice(0, i));
        if (path.indexOf('/') > 0) hung.add(path);
        [o.children, o.inherits].forEach(function (m) { m.forEach(function (to) { under.add(to); }); });
      });
      var elements = []; var byPath = new Map(); var pieces = []; var rooms = []; var min = [Infinity, Infinity, Infinity]; var max = [-Infinity, -Infinity, -Infinity]; var triangles = 0;
      var numberOf = function (path, cls, above) { var e = byPath.get(path); if (!e) { e = [elements.length + 1, path, cls, above ? above[0] : 0]; byPath.set(path, e); elements.push(e); } return e; };
      var times = function (a, b) { return a.map(function (r) { return [0, 1, 2, 3].map(function (c) { return r[0] * b[0][c] + r[1] * b[1][c] + r[2] * b[2][c] + r[3] * b[3][c]; }); }); };
      // USD's matrices take a row: a point times the node's own, then those above it.
      var moveOf = function (node) { var x = node.attributes.get(MOVE); var m = x && x.transform; return Array.isArray(m) && m.length === 4 && m.every(function (r) { return Array.isArray(r) && r.length === 4 && r.every(isNumber); }) ? m : null; };
      var meshInto = function (mesh, m, element, paint, room) {
        if (!isObject(mesh) || !Array.isArray(mesh.points) || !Array.isArray(mesh.faceVertexIndices)) return;
        var n = mesh.points.length; var ix = mesh.faceVertexIndices; var counts = Array.isArray(mesh.faceVertexCounts) ? mesh.faceVertexCounts : null;
        if (!n || !mesh.points.every(function (p) { return Array.isArray(p) && isNumber(p[0]) && isNumber(p[1]) && isNumber(p[2]); }) || !ix.every(function (i) { return Number.isInteger(i) && i >= 0 && i < n; })) return;
        var P = new Float64Array(n * 3); var I = [];
        for (var v = 0; v < n; v++) for (var c = 0; c < 3; c++) { var p = mesh.points[v]; var to = p[0] * m[0][c] + p[1] * m[1][c] + p[2] * m[2][c] + m[3][c]; P[v * 3 + c] = to; if (room) continue; if (to < min[c]) min[c] = to; if (to > max[c]) max[c] = to; }
        for (var at = 0, f = 0; at < ix.length; f++) {
          var size = counts ? counts[f] : 3;
          if (!(size >= 3) || at + size > ix.length) break;
          for (var k = 1; k + 1 < size; k++) I.push(ix[at], ix[at + k], ix[at + k + 1]);
          at += size;
        }
        if (room) { if (I.length) rooms.push({ id: element[0], pos: P, ix: I }); return; }
        triangles += I.length / 3;
        if (I.length) pieces.push({ element: element, paint: paint, positions: P, index: I });
      };
      var walk = function (at, m, element, mute, paint, on, room) {
        if (++steps > MOST) throw fail('ways', { most: MOST });
        var node = whole(at, [], known); var a = node.attributes; var x = a.get(CLASS); var cls = x && typeof x.code === 'string' ? x.code : '';
        // A room's own shape is told of also when it is hidden, since the view shows the rooms or not.
        if (isObject(a.get(SEEN)) && a.get(SEEN).visibility === 'invisible' && !(room && !cls)) return;
        if (cls) { room = cls === 'IfcSpace'; element = numberOf(at, cls, element); mute = UNSEEN.test(cls); }
        var c = a.get(PAINT); var o = a.get(OPACITY);
        if (Array.isArray(c) && c.length >= 3 && c.slice(0, 3).every(isNumber)) paint = [c[0], c[1], c[2], isNumber(o) ? Math.max(0, Math.min(1, o)) : 1];
        if (a.has(MESH) && room) meshInto(a.get(MESH), m, element, null, true);
        else if (a.has(MESH) && !mute) { element = element || numberOf(at, '', null); meshInto(a.get(MESH), m, element, paint); }
        node.children.forEach(function (target, name) {
          var way = at + '/' + name; var next = hung.has(way) ? way : target;
          if (on.has(target)) return;
          on.add(target);
          walk(next, times(moveOf(whole(next, [], known)) || ONE, m), element, mute, paint, on, room);
          on.delete(target);
        });
      };
      // The project is where a model hangs together; what a change took away stands beside it and is not drawn. Without one, all that nothing else has.
      var roots = []; objects.forEach(function (_o, path) { if (!under.has(path) && path.indexOf('/') < 0) roots.push(path); });
      var projects = roots.filter(function (path) { var x = whole(path, [], known).attributes.get(CLASS); return x && x.code === 'IfcProject'; });
      (projects.length ? projects : roots).forEach(function (path) { walk(path, moveOf(whole(path, [], known)) || ONE, null, false, null, new Set([path]), false); });
      var move = pieces.length ? moveOut(min, max) : [0, 0, 0]; var byRoom = new Map();
      rooms.forEach(function (r) {
        var x = byRoom.get(r.id) || { id: r.id, pos: [], ix: [] }; byRoom.set(r.id, x); var base = x.pos.length / 3;
        for (var i = 0; i < r.pos.length; i++) x.pos.push(r.pos[i] - move[i % 3]);
        for (var k = 0; k < r.ix.length; k++) x.ix.push(base + r.ix[k]);
      });
      return { elements: elements, triangles: triangles, rooms: Array.from(byRoom.values()), glb: pieces.length ? gltf(pieces, move) : null };
    }
    /** Coordinates far from zero are moved by whole metres: how far. */
    function moveOut(min, max) {
      var FAR = 10000; return [0, 1, 2].map(function (k) { return Math.max(Math.abs(min[k]), Math.abs(max[k])) > FAR ? Math.round((min[k] + max[k]) / 2) : 0; });
    }
    /** The pieces as a binary glTF in the view's frame, Y up: (x, y, z) becomes (x, z, -y), moved first. */
    function gltf(pieces, move) {
      var json = { asset: { version: '2.0', generator: 'Dataspatium' }, scene: 0, scenes: [{ nodes: [] }], nodes: [], meshes: [], materials: [], buffers: [{ byteLength: 0 }], bufferViews: [], accessors: [] };
      var chunks = []; var offset = 0; var materials = new Map(); var meshOf = new Map();
      var add = function (array, type, componentType, more) {
        json.bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: array.byteLength });
        chunks.push(array); offset += array.byteLength;
        json.accessors.push(Object.assign({ bufferView: json.bufferViews.length - 1, componentType: componentType, type: type }, more));
        return json.accessors.length - 1;
      };
      pieces.forEach(function (x) {
        var n = x.positions.length / 3; var out = new Float32Array(n * 3); var lo = [Infinity, Infinity, Infinity]; var hi = [-Infinity, -Infinity, -Infinity];
        for (var i = 0; i < n * 3; i += 3) {
          out[i] = x.positions[i] - move[0]; out[i + 1] = x.positions[i + 2] - move[2]; out[i + 2] = move[1] - x.positions[i + 1];
          for (var k = 0; k < 3; k++) { if (out[i + k] < lo[k]) lo[k] = out[i + k]; if (out[i + k] > hi[k]) hi[k] = out[i + k]; }
        }
        var paint = x.paint || [0.8, 0.8, 0.8, 1]; var key = paint.join();
        if (!materials.has(key)) { materials.set(key, json.materials.length); json.materials.push({ pbrMetallicRoughness: { baseColorFactor: paint, metallicFactor: 0, roughnessFactor: 1 }, alphaMode: paint[3] < 1 ? 'BLEND' : 'OPAQUE', doubleSided: true }); }
        if (!meshOf.has(x.element)) {
          var mesh = { primitives: [] }; meshOf.set(x.element, mesh); json.meshes.push(mesh);
          json.nodes.push({ name: x.element[1], mesh: json.meshes.length - 1, extras: { step: x.element[0], class: x.element[2] } }); json.scenes[0].nodes.push(json.nodes.length - 1);
        }
        meshOf.get(x.element).primitives.push({ attributes: { POSITION: add(out, 'VEC3', 5126, { count: n, min: lo, max: hi }) }, indices: add(new Uint32Array(x.index), 'SCALAR', 5125, { count: x.index.length }), material: materials.get(key) });
      });
      json.buffers[0].byteLength = offset;
      var head = new TextEncoder().encode(JSON.stringify(json)); var headLen = (head.length + 3) & ~3; var bytes = new Uint8Array(28 + headLen + offset); var view = new DataView(bytes.buffer);
      [0x46546c67, 2, bytes.length, headLen, 0x4e4f534a].forEach(function (v, i) { view.setUint32(i * 4, v, true); });
      bytes.fill(0x20, 20, 20 + headLen); bytes.set(head, 20);
      view.setUint32(20 + headLen, offset, true); view.setUint32(24 + headLen, 0x004e4942, true);
      var at = 28 + headLen; chunks.forEach(function (c) { bytes.set(new Uint8Array(c.buffer, c.byteOffset, c.byteLength), at); at += c.byteLength; });
      return bytes.buffer;
    }
    function facts() { return { shapes: nodes.reduce(function (n, x) { return n + (x[3].has(MESH) ? 1 : 0); }, 0), graph: { directed: true, nodes: nodes.length, edges: edges.length, labels: counted(nodes, 1), types: counted(edges, 3) }, stubs: nodes.length - objects.size }; }
    function read(files, names, wanted) {
      var total = files.reduce(function (n, f) { return n + f.byteLength; }, 0);
      if (total > MAX_BYTES) throw fail('size', { file: names.join(', ') });
      var sums = wanted ? files.map(function (f) { return sha256(new Uint8Array(f)); }) : null;
      compose(files.map(function (bytes, i) { return readLayer(bytes, names[i]); }));
      if (!objects.size) throw fail('empty', { file: names.join(', ') });
      build();
      var versions = Array.from(new Set(layers.map(function (x) { return String(x.header.ifcxVersion || ''); }).filter(Boolean)));
      return Object.assign(facts(), {
        version: versions.join(', '), order: layers.map(function (x) { return x.at; }), layers: layers.map(idOf), opinions: opinions.length, conflicts: conflicts.length, warnings: warnings, sums: sums,
        sample: { nodes: nodes.slice(0, 60).map(function (n) { return n[0]; }), edges: edges.slice(0, 2000).map(function (e) { return [e[1], e[2]]; }) },
      });
    }
    /** One row of a table as it is stored. */
    var ROW = {
      layers: function (x) {
        var h = x.header; var text = function (v) { return v === undefined || v === null || v === '' ? null : String(v); };
        return [x.at, idOf(x), text(h.timestamp), text(h.author), JSON.stringify(h), JSON.stringify(x.imports), JSON.stringify(x.schemas), x.entries];
      },
      nodes: function (x) {
        var o = Object.create(null);
        x[3].forEach(function (value, key) { var n = largeNumber(value); o[key] = n ? { size: large[n - 1].size } : value; });
        return [x[0], x[1], x[2], x[3].size ? JSON.stringify(o) : null];
      },
      edges: function (x) { return x; },
      opinions: function (x) { var n = largeNumber(x[4]); return [x[0], x[1], x[2], x[3], !x[2] ? null : x[4] === null ? 'delete' : 'value', n || x[4] === null ? null : JSON.stringify(x[4]), n || null]; },
      large: function (x, i) { return [i + 1, JSON.stringify(x.value)]; },
      conflicts: function (x) { return x; },
    };
    function part(name, from, most) {
      // The large values are numbered while the opinions are handed out, so they come after them.
      var list = { layers: layers, nodes: nodes, edges: edges, opinions: opinions, large: large, conflicts: conflicts }[name];
      var rows = []; var text = 0; var i = from;
      for (; i < list.length && rows.length < (most || PART_ROWS) && text < PART_TEXT; i++) {
        var row = ROW[name](list[i], i);
        for (var j = 0; j < row.length; j++) if (typeof row[j] === 'string') text += row[j].length;
        rows.push(row);
      }
      return { rows: rows, next: i < list.length ? i : -1 };
    }
    self.onmessage = function (ev) {
      var q = ev.data;
      try {
        if (q.shape) { var made = shape(); self.postMessage({ ok: made }, made.glb ? [made.glb] : []); return; }
        self.postMessage({ ok: q.read ? read(q.read, q.names, q.sums) : q.change ? readChange(q.change, q.name) : q.chain ? chain(q.chain, q.before) : q.text ? q.text.map(sumOf) : q.files ? q.files.map(function (x) { return sha256(new Uint8Array(x)); }) : q.words ? hold(q.words) : q.points ? points() : q.build ? (build(q.beside), facts()) : part(q.rows, q.from, q.most) });
      } catch (err) { self.postMessage({ error: { code: err && err.code || '', params: err && err.params || {}, message: String(err && err.message || err) } }); }
    };
  }

  D.define('data/ifcx-graph', ['platform/turns'], (turns) => {
    /** The attributes a shape is made of. */
    const SHAPE = ['bsi::ifc::class', 'usd::usdgeom::mesh', 'usd::xformop', 'usd::usdgeom::visibility', 'bsi::ifc::presentation::diffuseColor', 'bsi::ifc::presentation::opacity'];
    /** An error of the reading in words. */
    const inWords = (e) => Object.assign(new Error(e.code ? D.t('ifcxgraph.err.' + e.code, e.params) : e.message), { code: e.code }, e.params && e.params.field !== undefined ? { field: e.params.field } : {});
    /**
     * A worker to ask, one question at a time; close it when done. `change` reads a change as it was sent, `chain` goes on with the
     * versions' chain, `sums` gives the SHA-256 of texts, and the graph of a version is its words handed over with `hold` and then
     * `build`, whose nodes and edges are taken with `rows`.
     */
    function session() {
      const worker = D.workers.create({ namespace: 'ifcx-graph', source: D.workers.functionSource(dataspatiumIfcxGraph), name: 'ifcx-graph' });
      const ask = (message, transfer) => new Promise((resolve, reject) => {
        worker.onerror = (ev) => reject(new Error(String((ev && ev.message) || 'IFCX worker')));
        worker.onmessage = (ev) => (ev.data.error ? reject(inWords(ev.data.error)) : resolve(ev.data.ok));
        worker.postMessage(message, transfer || []);
      });
      return {
        ask, close: () => worker.terminate(),
        /** @param {Uint8Array} bytes @returns {Promise<any>} */
        change: async (bytes) => ask({ change: (await turns.copy(bytes)).buffer, name: D.t('ifcxgraph.change') }),
        /** @param {string[]} ids @param {string|null} [before] @returns {Promise<string[]>} */
        chain: (ids, before) => ask({ chain: ids, before: before || null }),
        /** @param {string[]} texts @returns {Promise<string[]>} */
        sums: (texts) => ask({ text: texts }),
        /** The sums of files' bytes. @param {Uint8Array[]} files @returns {Promise<string[]>} */
        sumsOf: async (files) => { const copies = []; for (const x of files) copies.push((await turns.copy(x)).buffer); return ask({ files: copies }, copies); },
        /** @param {any[][]} rows */
        hold: (rows) => ask({ words: rows }),
        /** @returns {Promise<{graph: any, stubs: number}>} */
        build: () => ask({ build: true }),
        /** The nodes and edges of the objects held alone, among the others that are `there` of those they point at. @param {(paths: string[]) => Promise<Set<string>>} there @returns {Promise<{nodes: any[][], edges: any[][]}>} */
        async some(there) {
          const beside = Array.from(await there(await ask({ points: true })));
          await ask({ build: true, beside });
          const out = { nodes: /** @type {any[][]} */ ([]), edges: /** @type {any[][]} */ ([]) };
          for (const [table, rows] of Object.entries(out)) await this.rows(table, (part) => { rows.push(...part); });
          return out;
        },
        /** Every shape among the words held. @returns {Promise<{elements: Array<[number, string, string, number]>, triangles: number, glb: ArrayBuffer|null}>} */
        shape: () => ask({ shape: true }),
        /** A table's rows part by part; the first `most` of them when it is given. @param {string} table @param {(rows: any[][]) => any} each @param {number} [most] */
        async rows(table, each, most) {
          for (let from = 0; from >= 0;) {
            const got = await ask({ rows: table, from, most });
            if (got.rows.length) await each(got.rows);
            from = most ? -1 : got.next;
          }
        },
      };
    }
    /**
     * Read files as the layers of one model, weakest first. Close it when its rows are taken.
     * @param {Array<{name: string, bytes: ArrayBuffer}>} files the bytes are handed over to the worker
     * @param {{sums?: boolean}} [options] sums: the files' SHA-256 in `info.sums`, where the page cannot work them out
     * @returns {Promise<{info: any, rows: (table: 'layers'|'nodes'|'edges'|'opinions'|'large'|'conflicts', each: (rows: any[][]) => any, most?: number) => Promise<void>, chain: (ids: string[], before?: string|null) => Promise<string[]>, close: () => void}>}
     */
    async function open(files, options = {}) {
      const worker = session();
      try {
        const buffers = files.map((f) => f.bytes);
        const info = await worker.ask({ read: buffers, names: files.map((f) => f.name), sums: !!options.sums }, buffers);
        return { info, rows: worker.rows, chain: worker.chain, close: worker.close };
      } catch (err) { worker.close(); throw err; }
    }
    /**
     * What a path is when what it inherits is counted (P-801): first what stands where it hangs (`window/Glass` is the part Glass that
     * the window has, its own or its type's), then what it inherits, then its own words, of which a deletion takes away what is under it.
     * Each value and part says which path it comes from.
     * @param {string} path
     * @param {(path: string) => Promise<Array<{layer: number, part: string, name: string, kind: string, value: any, size?: number}>>} opinions what the layers say of a path, weakest first
     * @returns {Promise<{attributes: Map<string, {value: any, size?: number, from: string}>, children: Map<string, {target: string, from: string}>}>}
     */
    async function resolve(path, opinions) {
      const done = new Map();
      /** What holds of a path's own words: the strongest layer's last, a layer's `none` taking back its own. */
      const own = async (at) => {
        const parts = { children: new Map(), inherits: new Map(), attributes: new Map() };
        for (const o of await opinions(at)) {
          const said = parts[o.part]; const key = o.name;
          const list = (said.get(key) || []).filter((x) => x.layer !== o.layer);
          if (o.kind !== 'none') list.push(o);
          if (list.length) said.set(key, list); else said.delete(key);
        }
        for (const said of Object.values(parts)) for (const [key, list] of said) said.set(key, list[list.length - 1]);
        return parts;
      };
      const node = async (at, trail) => {
        if (trail.includes(at)) throw new Error(D.t('ifcxgraph.err.inherits', { path: trail.slice(trail.indexOf(at)).concat(at).join(' → ') }));
        if (done.has(at)) return done.get(at);
        const way = trail.concat(at);
        const out = { attributes: new Map(), children: new Map() };
        const under = async (target) => {
          const x = await node(target, way);
          for (const [k, v] of x.attributes) out.attributes.set(k, v);
          for (const [k, v] of x.children) out.children.set(k, v);
        };
        const words = await own(at);
        const slash = at.lastIndexOf('/');
        if (slash > 0) {
          const part = (await node(at.slice(0, slash), way)).children.get(at.slice(slash + 1));
          if (part && part.target !== at) await under(part.target);
        }
        for (const o of words.inherits.values()) if (o.kind === 'value') await under(o.value);
        for (const [k, o] of words.children) if (o.kind === 'delete') out.children.delete(k); else out.children.set(k, { target: o.value, from: at });
        for (const [k, o] of words.attributes) if (o.kind === 'delete') out.attributes.delete(k); else out.attributes.set(k, Object.assign({ value: o.value, from: at }, o.size ? { size: o.size } : {}));
        done.set(at, out);
        return out;
      };
      return node(path, []);
    }
    return { open, session, resolve, SHAPE };
  });
})();
