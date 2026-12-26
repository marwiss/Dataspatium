// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for engines/python/wasm-locals: a WebAssembly function with thousands of locals keeps its meaning when they become globals of the
 * module, and everything else is given to the browser as it was (P-2985).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');

  const enc = (n) => { const o = []; do { const x = n & 127; n >>>= 7; o.push(n ? x | 128 : x); } while (n); return o; };
  const section = (id, body) => [id, ...enc(body.length), ...body];
  const name = (s) => [s.length, ...Array.from(s, (c) => c.charCodeAt(0))];
  /**
   * (n: i32, start: i32) -> i32 with `count` i32 locals, one i64 and one f64, and a global of its own: a loop that adds the i64 and the
   * f64 n times, a tee, and a local nobody has set.
   */
  function made(count) {
    const last = 2 + count - 1; const wide = 2 + count; const real = wide + 1; const L = (x) => enc(x);
    const body = [3, ...enc(count), 0x7f, 1, 0x7e, 1, 0x7c,
      0x20, 1, 0x21, ...L(last), // last = start
      0x03, 0x40, // loop
      0x20, ...L(wide), 0x42, 2, 0x7c, 0x21, ...L(wide), // wide += 2
      0x20, ...L(real), 0x44, 0, 0, 0, 0, 0, 0, 0xe0, 0x3f, 0xa0, 0x21, ...L(real), // real += 0.5
      0x20, 0, 0x41, 1, 0x6b, 0x22, 0, 0x22, 2, 0x0d, 0, 0x0b, // the first own local = n - 1; again while it is not 0
      0x20, ...L(last), 0x20, ...L(wide), 0xa7, 0x6a, 0x20, ...L(real), 0xaa, 0x6a, 0x20, 2, 0x6a, 0x20, 3, 0x6a, 0x23, 0, 0x6a, 0x0b];
    return new Uint8Array([0, 0x61, 0x73, 0x6d, 1, 0, 0, 0,
      ...section(1, [1, 0x60, 2, 0x7f, 0x7f, 1, 0x7f]), ...section(3, [1, 0]), ...section(6, [1, 0x7f, 0, 0x41, 7, 0x0b]),
      ...section(7, [1, ...name('f'), 0, 0]), ...section(10, [1, ...enc(body.length), ...body])]);
  }

  test('python: a WebAssembly function with thousands of locals means the same when they are globals, also the second time it is called', (assert) => {
    const { fewerLocals } = D.require('engines/python/wasm-locals');
    const bytes = made(3000); const slim = fewerLocals(bytes);
    assert.ok(slim !== bytes && WebAssembly.validate(/** @type {any} */ (slim)), 'rewritten, and still a module');
    const f = (b) => /** @type {any} */ (new WebAssembly.Instance(new WebAssembly.Module(b)).exports).f;
    const was = f(bytes); const now = f(slim);
    const signed = new Int8Array(bytes.buffer, 0, bytes.length); assert.equal(f(fewerLocals(signed))(10, 100), 132, 'as Pyodide hands them over');
    // start + 2n + n/2 + 0 + 0 + 7
    assert.equal(was(10, 100), 132);
    for (const [n, start] of [[10, 100], [4, 1], [1, 0], [1000, -5]]) assert.equal(now(n, start), was(n, start), `${n}, ${start}`);
    assert.ok(slim.byteLength < bytes.length + 3002 * 16, 'no larger than the locals explain');
  });

  test('python: a module without such a function, and what is no module, is given on untouched', (assert) => {
    const { fewerLocals } = D.require('engines/python/wasm-locals');
    for (const b of [made(1500), new Uint8Array([1, 2, 3]), new Uint8Array(0), made(3000).subarray(0, 100)]) assert.ok(fewerLocals(b) === b);
    // An instruction that is not known here (vectors) leaves the module as it is.
    const odd = made(3000); odd[odd.length - 1 - 3] = 0xfd; assert.ok(fewerLocals(odd) === odd);
  });
})();
