// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Long work on the main thread in turns (P-440), so that the page can draw and answer between them: a pace says when a turn has
 * lasted long enough, and rest() gives the page its turn. By a message channel, since a timer in a hidden tab waits a whole second.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('platform/turns', [], () => {
    /** How long a turn may last, in ms: well under the 50 of a long task. */
    const MOST = 16;
    /** The same for work that goes on beside other work: several turns may come after one another before the page draws (P-2320). */
    const SHORT = 8;
    /** @type {Array<() => void>} */ const waiting = [];
    const channel = new MessageChannel();
    channel.port1.onmessage = () => { const go = waiting.shift(); if (go) go(); };
    /** The page's turn. @returns {Promise<void>} */
    const next = () => new Promise((resolve) => { waiting.push(resolve); channel.port2.postMessage(0); });
    /**
     * A pace for a loop: `if (pace.due()) await pace.rest();` in each round.
     * @param {number} [most] ms @returns {{due: () => boolean, rest: () => Promise<void>}}
     */
    function pace(most = MOST) {
      let since = performance.now();
      return { due: () => performance.now() - since > most, rest: async () => { await next(); since = performance.now(); } };
    }
    /**
     * Texts made of rows, joined in pieces of a few thousand rows, for a Blob. @template T @param {T[]} rows
     * @param {(row: T, n: number) => string} textOf @returns {Promise<string[]>}
     */
    async function texts(rows, textOf) {
      const turn = pace(); const out = []; let piece = [];
      for (let i = 0; i < rows.length; i++) {
        piece.push(textOf(rows[i], i));
        if (piece.length >= 2000 || turn.due()) { out.push(piece.join('')); piece = []; if (turn.due()) await turn.rest(); }
      }
      if (piece.length) out.push(piece.join(''));
      return out;
    }
    /** The most letters written as bytes at a time. */
    const PORTION = 400000;
    /** Texts after one another as the bytes of one file (UTF-8), in turns: a file of several megabytes takes longer than one. @param {string[]} pieces @returns {Promise<Uint8Array>} */
    async function bytes(pieces) {
      const encoder = new TextEncoder(); const turn = pace(); const parts = []; let size = 0; let words = '';
      const write = async () => {
        for (let from = 0; from < words.length;) {
          let to = Math.min(words.length, from + PORTION); const last = words.charCodeAt(to - 1);
          // Two halves of one letter are never parted.
          if (to < words.length && last >= 0xd800 && last < 0xdc00) to++;
          const part = encoder.encode(words.slice(from, to)); parts.push(part); size += part.length; from = to; if (turn.due()) await turn.rest();
        }
        words = '';
      };
      for (const x of pieces) { words += x; if (words.length >= PORTION) await write(); }
      await write(); const out = new Uint8Array(size); let at = 0; for (const x of parts) { out.set(x, at); at += x.length; } return out;
    }
    /** The most bytes copied at a time: a few milliseconds, with the memory's first use. */
    const PIECE = 4 * 1024 * 1024;
    /**
     * A copy of a file's bytes with a buffer of its own, to hand over to a worker (transfer). In turns: a file of a hundred megabytes
     * copied at once, or cloned by postMessage, holds the page for a tenth of a second (P-1886).
     * @param {Uint8Array|ArrayBuffer} from @returns {Promise<Uint8Array<ArrayBuffer>>}
     */
    async function copy(from) {
      const all = from instanceof Uint8Array ? from : new Uint8Array(from);
      if (all.length <= PIECE) return new Uint8Array(all);
      const out = new Uint8Array(all.length); const turn = pace();
      for (let at = 0; at < all.length; at += PIECE) { if (turn.due()) await turn.rest(); out.set(all.subarray(at, at + PIECE), at); }
      return out;
    }
    /**
     * A file's bytes as a Blob (a download, a request's body), in turns: `new Blob([bytes])` copies them all at once, a Blob made of
     * Blobs copies nothing (P-1925). @param {any} from bytes, or a text @param {string} [type] @returns {Promise<Blob>}
     */
    async function blob(from, type = '') {
      const all = from instanceof ArrayBuffer ? new Uint8Array(from) : ArrayBuffer.isView(from) ? new Uint8Array(from.buffer, from.byteOffset, from.byteLength) : null;
      if (!all || all.length <= PIECE) return new Blob([from], { type });
      const parts = []; const turn = pace();
      for (let at = 0; at < all.length; at += PIECE) { if (turn.due()) await turn.rest(); parts.push(new Blob([/** @type {any} */ (all.subarray(at, at + PIECE))])); }
      return new Blob(parts, { type });
    }
    /**
     * The buffer of bytes just read, which nobody else holds: itself when the bytes are all of it, else a copy in turns (P-1925).
     * @param {Uint8Array} bytes @returns {Promise<ArrayBuffer>}
     */
    async function own(bytes) { return bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength ? /** @type {ArrayBuffer} */ (bytes.buffer) : (await copy(bytes)).buffer; }
    /** Work written as a generator, whose every `yield` is a place where it may rest, done in turns. @template T @param {Generator<any, T, any>} work @param {number} [most] ms @returns {Promise<T>} */
    async function through(work, most = MOST) { const turn = pace(most); for (;;) { const x = work.next(); if (x.done) return x.value; if (turn.due()) await turn.rest(); } }
    /** The same at once, without a rest. @template T @param {Generator<any, T, any>} work @returns {T} */
    function whole(work) { for (;;) { const x = work.next(); if (x.done) return x.value; } }
    return { MOST, SHORT, next, pace, texts, bytes, copy, blob, own, through, whole };
  });
})();
