// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** The SHA-256 of a file (P-1916, platform/digest): a large one is counted in a worker, with the same answer as the page's own, which is there when no worker is. */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const digest = D.require('platform/digest'); const workers = D.require('platform/workers');
  const own = async (/** @type {any} */ bytes) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), (b) => b.toString(16).padStart(2, '0')).join('');
  /** Bytes that differ along the file, a little over what goes to the worker. */
  function large() { const out = new Uint8Array(digest.LARGE * 2 + 4321); for (let i = 0; i < out.length; i += 97) out[i] = (i * 31) & 255; out[out.length - 1] = 7; return out; }
  /** What the work asks of the workers and of the page's own WebCrypto. @param {() => Promise<any>} work @param {(real: any, o: any) => any} [create] */
  async function watched(work, create) {
    digest.stop(); const real = workers.create; const count = crypto.subtle.digest; const seen = { workers: 0, page: /** @type {number[]} */ ([]) };
    workers.create = (/** @type {any} */ o) => { if (o.namespace === 'digest') seen.workers++; return o.namespace === 'digest' && create ? create(real, o) : real(o); };
    crypto.subtle.digest = /** @type {any} */ (function (/** @type {any} */ name, /** @type {any} */ bytes) { seen.page.push(bytes.byteLength); return count.call(crypto.subtle, name, bytes); });
    try { return Object.assign(seen, { got: await work() }); } finally { digest.stop(); workers.create = real; delete /** @type {any} */ (crypto.subtle).digest; if (crypto.subtle.digest !== count) crypto.subtle.digest = count; }
  }

  test('the SHA-256 of a file: a worker that cannot be had, or that fails, leaves it to the page (P-1916)', async (assert) => {
    const bytes = large(); const want = await own(bytes);
    const none = await watched(() => digest.sha256Hex(bytes), () => { throw new Error('no worker here'); }); assert.equal(none.got, want); assert.deepEqual(none.page, [bytes.length], 'the page counted it');
    const broken = await watched(() => digest.sha256Hex(bytes), () => { const w = /** @type {any} */ ({ terminate() {}, postMessage() { setTimeout(() => w.onerror({ message: 'gone' }), 0); } }); return w; });
    assert.equal(broken.got, want); assert.deepEqual([broken.workers, broken.page.length], [1, 1], 'tried, and then on the page');
  });
  test('the SHA-256 of a file: a large one in a worker, a small one on the page, with the same answer, and the bytes stay (P-1916)', async (assert) => {
    assert.equal(await digest.sha256Hex(new TextEncoder().encode('abc')), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad', 'the standard\'s own example');
    const bytes = large(); const want = await own(bytes); const small = bytes.slice(0, 1000);
    const seen = await watched(() => Promise.all([digest.sha256Hex(bytes), digest.sha256Hex(bytes.buffer), digest.sha256Hex(bytes.subarray(5))])); assert.deepEqual(seen.got, [want, want, await own(bytes.subarray(5))], 'an array, a buffer and a part of one');
    assert.deepEqual([seen.workers, seen.page], [1, []], 'one worker for all of them, and nothing on the page'); assert.deepEqual([bytes.length, bytes[bytes.length - 1]], [digest.LARGE * 2 + 4321, 7], 'the bytes are still the caller\'s');
    const few = await watched(() => digest.sha256Hex(small)); assert.deepEqual([few.workers, few.page], [0, [1000]]); assert.equal(few.got, await own(small));
  });
})();
