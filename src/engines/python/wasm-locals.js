// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Keeps the browser from taking gigabytes for one function of a WebAssembly module.
 *
 * Chromium's compilers keep, for every place in a function where paths meet, the state of every local. IfcOpenShell's schema
 * parsers have a function each that describes the whole schema: a megabyte, with 3 000 to 3 900 locals and 18 000 such places. Compiling the
 * one of IFC4 takes 2.2 GB and three seconds, the first time a model is read (measured, P-2985); all the rest of the module takes 0.03 GB. A phone
 * or a tablet may lose the page for it.
 *
 * In the python worker the module is therefore given to the browser with those locals as variables of the module (globals), whose state
 * is not kept at every meeting: the same function in 0.04 GB and 0.05 s.
 *
 * What makes that safe:
 * - Only a function with more than `locals` locals and more than `bytes` bytes is touched; no other in the wheels is near it.
 * - A local is zero at each call and belongs to that call. The globals are set to zero at the start of each call, and a mark says that the
 *   function is running: were it entered again before it had ended, it stops with an error instead of reckoning with another call's
 *   values. It marks itself done at every way out but an exception, after which a new call also stops with an error.
 * - Whatever is not understood leaves the module as it was, and so does a result the browser does not accept; the console says so.
 * - The downloaded file is checked against its SHA-256 before it is kept, and it is kept as it came: this is done to a copy in the
 *   worker's memory each time it is compiled, so another build of the library works too (LGPL).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;

  /**
   * The module with the locals of its largest functions as globals, or the very same bytes when it has no such function. Runs inside
   * the worker: standalone. @param {ArrayBuffer|ArrayBufferView} source @param {{locals?: number, bytes?: number, told?: (text: string) => void}} [options]
   * locals, bytes: a function with more than both is rewritten; told: hears why a module that has one is left as it is @returns {ArrayBuffer|ArrayBufferView}
   */
  function fewerLocals(source, options) {
    'use strict';
    var MANY = (options && options.locals) || 2000; var LARGE = options && options.bytes !== undefined ? options.bytes : 300000; var many = [];
    var view = /** @type {any} */ (source);
    var b = ArrayBuffer.isView(view) ? new Uint8Array(view.buffer, view.byteOffset, view.byteLength) : new Uint8Array(view);
    var at = 0;
    function leb() { var r = 0; var m = 1; for (;;) { var x = b[at++]; if (x === undefined) throw new Error('the module ends too early'); r += (x & 127) * m; if (x < 128) return r; m *= 128; } }
    function enc(n) { var o = []; do { var x = n % 128; n = Math.floor(n / 128); o.push(n ? x | 128 : x); } while (n); return o; }
    /** Bytes that grow. */
    function Out(size) { this.b = new Uint8Array(size); this.n = 0; }
    Out.prototype.room = function (n) { if (this.n + n > this.b.length) { var g = new Uint8Array(Math.max(this.b.length * 1.5, this.n + n)); g.set(this.b.subarray(0, this.n)); this.b = g; } };
    Out.prototype.put = function (list) { this.room(list.length); this.b.set(list, this.n); this.n += list.length; };
    Out.prototype.done = function () { return this.b.subarray(0, this.n); };
    /** The constant zero of a number type; another type is not known here. */
    function zero(t) { if (t === 0x7f) return [0x41, 0]; if (t === 0x7e) return [0x42, 0]; if (t === 0x7d) return [0x43, 0, 0, 0, 0]; if (t === 0x7c) return [0x44, 0, 0, 0, 0, 0, 0, 0, 0]; throw new Error('a local of type ' + t); }
    /** Steps over one instruction from `at` and returns its code. */
    function step() {
      var o = b[at++]; var k;
      if ((o >= 0x02 && o <= 0x04) || (o >= 0x06 && o <= 0x09) || o === 0x0c || o === 0x0d || o === 0x10 || o === 0x12 || o === 0x18 || (o >= 0x20 && o <= 0x26) || o === 0x41 || o === 0x42 || o === 0xd2) leb();
      else if (o === 0x11 || o === 0x13) { leb(); leb(); } else if (o === 0x0e) { for (k = leb() + 1; k > 0; k--) leb(); }
      else if (o >= 0x28 && o <= 0x3e) { leb(); leb(); } else if (o === 0x3f || o === 0x40 || o === 0xd0) at++; else if (o === 0x43) at += 4; else if (o === 0x44) at += 8;
      else if (o === 0xfc) { k = leb(); if (k === 8 || k === 10 || k === 12 || k === 14) { leb(); leb(); } else if (k > 7 && k < 18) leb(); else if (k > 17) throw new Error('instruction fc ' + k); }
      else if (!(o === 0 || o === 1 || o === 5 || o === 0x0b || o === 0x0f || o === 0x19 || o === 0x1a || o === 0x1b || (o >= 0x45 && o <= 0xc4) || o === 0xd1)) throw new Error('instruction ' + o);
      return o;
    }
    try {
      if (b.length < 8 || b[0] !== 0 || b[1] !== 0x61 || b[2] !== 0x73 || b[3] !== 0x6d) return source;
      var sections = []; var where = {};
      for (at = 8; at < b.length;) { var id = b[at++]; var size = leb(); var s = { id: id, from: at, to: at + size }; sections.push(s); if (id) where[id] = s; at += size; }
      if (!where[10] || !where[1] || !where[3]) return source;
      // Which functions have so many locals: only their declarations are read.
      var i; var k; var n; var end; var total;
      at = where[10].from; var functions = leb();
      for (i = 0; i < functions; i++) { size = leb(); end = at + size; total = 0; for (n = leb(); n > 0; n--) { total += leb(); at++; } if (total > MANY && size > LARGE) many.push({ index: i, to: end }); at = end; }
      if (!many.length) return source;
      var params = []; var results = []; at = where[1].from;
      for (n = leb(); n > 0; n--) { if (b[at++] !== 0x60) throw new Error('a type that is no function'); k = leb(); params.push(k); at += k; k = leb(); results.push(k === 0 ? 0x40 : k === 1 ? b[at] : -1); at += k; }
      var typeOf = []; at = where[3].from; for (n = leb(); n > 0; n--) typeOf.push(leb());
      var globals = 0;
      if (where[2]) {
        at = where[2].from;
        for (n = leb(); n > 0; n--) {
          k = leb(); at += k; k = leb(); at += k; var kind = b[at++];
          if (kind === 0) leb(); else if (kind === 1) { at++; k = leb(); leb(); if (k & 1) leb(); } else if (kind === 2) { k = leb(); leb(); if (k & 1) leb(); } else if (kind === 3) { at += 2; globals++; } else if (kind === 4) { at++; leb(); } else throw new Error('an import of kind ' + kind);
        }
        if (at !== where[2].to) throw new Error('the imports do not add up');
      }
      var own = 0; var ownFrom = 0; if (where[6]) { at = where[6].from; own = leb(); ownFrom = at; }
      var added = []; var code = new Out(Math.ceil((where[10].to - where[10].from) * 1.3)); code.put(enc(functions));
      at = where[10].from; leb();
      for (i = 0; i < functions; i++) {
        var head = at; size = leb(); end = at + size;
        if (!many.some(function (m) { return m.index === i; })) { code.put(b.subarray(head, end)); at = end; continue; }
        var first = params[typeOf[i]]; var base = globals + own + added.length; var body = new Out(Math.ceil(size * 1.3)); 
        var result = results[typeOf[i]]; if (result === -1 || result === undefined) throw new Error('a function with more than one result');
        // The mark that it runs: entered again meanwhile, it stops. The body stands in a block, so that a branch out of it comes to the unmarking.
        var mark = enc(globals + own + added.length); added.push(0x7f); base++; var unmark = [0x41, 0, 0x24].concat(mark);
        body.put([0].concat([0x23], mark, [0x04, 0x40, 0x00, 0x0b, 0x41, 1, 0x24], mark));
        for (n = leb(); n > 0; n--) { k = leb(); var type = b[at++]; for (; k > 0; k--) { body.put(zero(type)); body.put([0x24].concat(enc(globals + own + added.length))); added.push(type); } }
        body.put([0x02, result]);
        while (at < end) {
          var from = at; var o = step();
          if (o === 0x0f) body.put(unmark); else if (o === 0x12 || o === 0x13) throw new Error('a tail call');
          if (o === 0x20 || o === 0x21 || o === 0x22) {
            var to = at; at = from + 1; var x = leb(); at = to;
            if (x >= first) { var g = enc(base + x - first); if (o !== 0x20) body.put([0x24].concat(g)); if (o !== 0x21) body.put([0x23].concat(g)); continue; }
          }
          body.put(b.subarray(from, at));
        }
        if (at !== end) throw new Error('a function does not add up');
        body.put(unmark.concat([0x0b])); code.put(enc(body.n)); code.put(body.done());
      }
      var vars = new Out(added.length * 8 + 64 + (where[6] ? where[6].to - ownFrom : 0)); vars.put(enc(own + added.length));
      if (where[6]) vars.put(b.subarray(ownFrom, where[6].to));
      added.forEach(function (t) { vars.put([t, 1].concat(zero(t), [0x0b])); });
      var out = new Out(b.length + code.n - (where[10].to - where[10].from) + vars.n + 64); out.put(b.subarray(0, 8));
      var section = function (id, bytes) { out.put([id].concat(enc(bytes.length))); out.put(bytes); }; var written = false;
      sections.forEach(function (s) {
        // The globals stand before the exports and what comes after them; section 13 (tags) stands before the globals.
        if (!written && s.id >= 6 && s.id <= 12) { section(6, vars.done()); written = true; if (s.id === 6) return; }
        section(s.id, s.id === 10 ? code.done() : b.subarray(s.from, s.to));
      });
      var slim = out.b.slice(0, out.n);
      if (!WebAssembly.validate(slim)) throw new Error('the browser does not accept the rewritten module');
      return slim;
    } catch (err) {
      if (many.length && options && options.told) options.told('a WebAssembly function with very many locals is compiled as it is, which may take gigabytes of memory: ' + String((err && err.message) || err));
      return source;
    }
  }

  /** Has the worker's own WebAssembly take modules through `fewerLocals`. Runs inside the worker. @param {(bytes: any, options: any) => any} slim */
  function slimWebAssembly(slim) {
    'use strict';
    var W = self.WebAssembly; var Module = W.Module; var compile = W.compile; var instantiate = W.instantiate;
    // Pyodide hands over a wheel's modules as Int8Array.
    var given = function (x) { return x instanceof ArrayBuffer || ArrayBuffer.isView(x) ? slim(x, { told: function (text) { console.warn('[python] ' + text); } }) : x; };
    W.Module = new Proxy(Module, { construct: function (target, args, as) { return Reflect.construct(target, [given(args[0])].concat(args.slice(1)), as === W.Module ? target : as); } });
    W.compile = function (x) { var a = Array.prototype.slice.call(arguments); a[0] = given(x); return compile.apply(W, a); };
    W.instantiate = function (x) { var a = Array.prototype.slice.call(arguments); a[0] = given(x); return instantiate.apply(W, a); };
  }

  D.define('engines/python/wasm-locals', [], () => ({
    fewerLocals,
    /** The source that a worker runs before anything is compiled. @returns {string} */
    source: () => `(${slimWebAssembly.toString()})(${fewerLocals.toString()});`,
  }));
})();
