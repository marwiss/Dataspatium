// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Decompression of bzip2 (`.bz2`; PLAN 12 c, for OpenStreetMap extracts such as `.osm.bz2`), written from the format's
 * description: the stream header `BZh` and its block size, then blocks of Huffman-coded move-to-front symbols with runs of
 * zeros (RUNA, RUNB), the Burrows–Wheeler transform undone by its origin pointer, and the first run-length coding (four equal
 * bytes and a count) undone. Each block's CRC (CRC-32, most significant bit first) is checked, and streams written one after
 * another (by parallel compressors) are read in turn. Randomised blocks, which no compressor has written since 0.9.5, are
 * refused. The decompression breathes between blocks so that the page is never held long, and stops at `maxBytes` of output.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('io/bzip2', [], () => {
    const BLOCK_MAGIC = [0x314159, 0x265359];
    const END_MAGIC = [0x177245, 0x385090];
    const breathe = () => new Promise((resolve) => setTimeout(resolve, 0));
    /** The CRC-32 table of bzip2: polynomial 0x04c11db7, most significant bit first. */
    const CRC = (() => {
      const t = new Uint32Array(256);
      for (let i = 0; i < 256; i++) {
        let c = i << 24;
        for (let k = 0; k < 8; k++) c = c & 0x80000000 ? (c << 1) ^ 0x04c11db7 : c << 1;
        t[i] = c >>> 0;
      }
      return t;
    })();

    /** Whether bytes begin as a bzip2 stream: `BZh`, a block size 1–9, and a block or the end. @param {Uint8Array} b */
    function isBzip2(b) {
      return !!b && b.length >= 10 && b[0] === 0x42 && b[1] === 0x5a && b[2] === 0x68 && b[3] >= 0x31 && b[3] <= 0x39
        && ((b[4] === 0x31 && b[5] === 0x41 && b[6] === 0x59) || (b[4] === 0x17 && b[5] === 0x72 && b[6] === 0x45));
    }

    const broken = () => new Error('bzip2: the data is damaged or not bzip2');

    /** A reader of bits, most significant first. @param {Uint8Array} input */
    function bitReader(input) {
      let pos = 0; let buf = 0; let count = 0;
      return {
        /** @param {number} n at most 24 */
        bits(n) {
          while (count < n) {
            if (pos >= input.length) throw broken();
            buf = ((buf & 0xffffff) << 8) | input[pos++];
            count += 8;
          }
          count -= n;
          return (buf >>> count) & ((1 << n) - 1);
        },
        /** Skip to the next whole byte (between streams). */
        align() { count -= count % 8; },
        /** The bytes not yet read, counting those in the buffer. */
        left() { return input.length - pos + Math.floor(count / 8); },
        /** Peek at the next whole bytes after aligning (the next stream's header). @param {number} n */
        peek(n) { const back = Math.floor(count / 8); return input.subarray(pos - back, pos - back + n); },
        /** Drop the buffered bits and continue at the next whole byte. */
        reset() { pos -= Math.floor(count / 8); count = 0; buf = 0; },
      };
    }

    /** The decoding tables of one Huffman code from its lengths (canonical, as bzip2 assigns them). @param {Uint8Array} len */
    function huffman(len) {
      let min = 32; let max = 0;
      for (const l of len) { if (l < min) min = l; if (l > max) max = l; }
      const count = new Int32Array(max + 2);
      for (const l of len) count[l]++;
      const perm = new Int32Array(len.length);
      let p = 0;
      for (let l = min; l <= max; l++) for (let s = 0; s < len.length; s++) if (len[s] === l) perm[p++] = s;
      const limit = new Int32Array(max + 2); const base = new Int32Array(max + 2);
      let code = 0; let idx = 0;
      for (let l = min; l <= max; l++) {
        base[l] = idx - code;
        code += count[l]; idx += count[l];
        limit[l] = code - 1;
        code <<= 1;
      }
      return { min, max, limit, base, perm };
    }

    /**
     * One block: its symbols decoded into the block's bytes (`tt`), the transform undone and the runs written to `out`.
     * @param {ReturnType<typeof bitReader>} r @param {number} blockSize @param {Uint32Array} tt @param {(b: number) => void} put
     * @returns {number} the block's CRC as stored
     */
    function block(r, blockSize, tt, put) {
      const stored = ((r.bits(16) << 16) | r.bits(16)) >>> 0;
      if (r.bits(1)) throw new Error('bzip2: randomised blocks are not read');
      const origPtr = r.bits(24);
      const used = r.bits(16);
      const symbols = [];
      for (let i = 0; i < 16; i++) {
        if (!(used & (0x8000 >> i))) continue;
        const b = r.bits(16);
        for (let j = 0; j < 16; j++) if (b & (0x8000 >> j)) symbols.push(i * 16 + j);
      }
      if (!symbols.length) throw broken();
      const alpha = symbols.length + 2;
      const groups = r.bits(3);
      if (groups < 2 || groups > 6) throw broken();
      const nSelectors = r.bits(15);
      if (!nSelectors) throw broken();
      const order = Array.from({ length: groups }, (_v, i) => i);
      const selectors = new Uint8Array(nSelectors);
      for (let i = 0; i < nSelectors; i++) {
        let j = 0;
        while (r.bits(1)) { j++; if (j >= groups) throw broken(); }
        const v = order[j]; order.splice(j, 1); order.unshift(v);
        selectors[i] = v;
      }
      const tables = [];
      for (let t = 0; t < groups; t++) {
        const len = new Uint8Array(alpha);
        let cur = r.bits(5);
        for (let i = 0; i < alpha; i++) {
          for (;;) {
            if (cur < 1 || cur > 20) throw broken();
            if (!r.bits(1)) break;
            cur += r.bits(1) ? -1 : 1;
          }
          len[i] = cur;
        }
        tables.push(huffman(len));
      }
      const mtf = new Uint8Array(256);
      for (let i = 0; i < 256; i++) mtf[i] = i;
      const byteCount = new Int32Array(256);
      const eob = symbols.length + 1;
      let n = 0; let left = 0; let selector = -1; let table = tables[0];
      let run = 0; let runPos = 0;
      for (;;) {
        if (!left) { selector++; if (selector >= nSelectors) throw broken(); table = tables[selectors[selector]]; left = 50; }
        left--;
        let l = table.min; let v = r.bits(l); let sym = -1;
        while (l <= table.max) {
          if (v <= table.limit[l]) { sym = table.perm[v + table.base[l]]; break; }
          v = (v << 1) | r.bits(1); l++;
        }
        if (sym < 0) throw broken();
        if (sym <= 1) {
          if (!runPos) { runPos = 1; run = 0; }
          run += (sym + 1) * runPos; runPos *= 2;
          if (run > blockSize) throw broken();
          continue;
        }
        if (runPos) {
          runPos = 0;
          const b = symbols[mtf[0]];
          if (n + run > blockSize) throw broken();
          byteCount[b] += run;
          for (let k = 0; k < run; k++) tt[n++] = b;
        }
        if (sym === eob) break;
        const i = sym - 1;
        const m = mtf[i];
        mtf.copyWithin(1, 0, i); mtf[0] = m;
        const b = symbols[m];
        if (n >= blockSize) throw broken();
        byteCount[b]++;
        tt[n++] = b;
      }
      if (origPtr >= n) throw broken();
      // Undo the transform: each byte's place in the sorted first column points back to its place in the block.
      const start = new Int32Array(256);
      for (let i = 0, sum = 0; i < 256; i++) { start[i] = sum; sum += byteCount[i]; }
      for (let i = 0; i < n; i++) { const b = tt[i] & 0xff; tt[start[b]++] |= i << 8; }
      let pos = tt[origPtr] >>> 8;
      let crc = 0xffffffff; let last = -1; let same = 0;
      const emit = (b) => { crc = ((crc << 8) ^ CRC[((crc >>> 24) ^ b) & 0xff]) >>> 0; put(b); };
      for (let k = 0; k < n; k++) {
        const t = tt[pos]; const ch = t & 0xff; pos = t >>> 8;
        // Four equal bytes are followed by a count of more of them.
        if (same === 4) { for (let c = 0; c < ch; c++) emit(last); same = 0; continue; }
        if (ch === last) same++; else { same = 1; last = ch; }
        emit(ch);
      }
      if ((~crc >>> 0) !== stored) throw new Error('bzip2: a block does not match its checksum');
      return stored;
    }

    /**
     * Decompress bzip2 bytes.
     * @param {Uint8Array} input @param {{maxBytes?: number}} [options]
     * @returns {Promise<Uint8Array>}
     */
    async function decompress(input, options = {}) {
      const max = options.maxBytes || Infinity;
      let out = new Uint8Array(Math.min(Math.max(input.length * 6, 1 << 16), Number.isFinite(max) ? max + 1 : 1 << 30));
      let size = 0;
      const put = (b) => {
        if (size >= out.length) {
          if (size >= max) { const err = new Error('bzip2: the output is larger than allowed'); /** @type {any} */ (err).tooLarge = true; throw err; }
          const grown = new Uint8Array(Math.min(out.length * 2, Number.isFinite(max) ? max + 1 : out.length * 2));
          grown.set(out); out = grown;
        }
        out[size++] = b;
      };
      const r = bitReader(input);
      let first = true;
      while (first || (r.left() >= 4 && isBzip2(r.peek(10)))) {
        if (!first) r.reset();
        first = false;
        if (r.bits(8) !== 0x42 || r.bits(8) !== 0x5a || r.bits(8) !== 0x68) throw broken();
        const level = r.bits(8) - 0x30;
        if (level < 1 || level > 9) throw broken();
        const tt = new Uint32Array(level * 100000);
        let combined = 0;
        for (;;) {
          const a = r.bits(24); const b = r.bits(24);
          if (a === END_MAGIC[0] && b === END_MAGIC[1]) {
            const stored = ((r.bits(16) << 16) | r.bits(16)) >>> 0;
            if (stored !== combined) throw new Error('bzip2: the stream does not match its checksum');
            r.align();
            break;
          }
          if (a !== BLOCK_MAGIC[0] || b !== BLOCK_MAGIC[1]) throw broken();
          const crc = block(r, level * 100000, tt, put);
          combined = (((combined << 1) | (combined >>> 31)) ^ crc) >>> 0;
          tt.fill(0);
          await breathe();
        }
      }
      if (size > max) { const err = new Error('bzip2: the output is larger than allowed'); /** @type {any} */ (err).tooLarge = true; throw err; }
      return out.subarray(0, size);
    }

    return { decompress, isBzip2 };
  });
})();
