// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * PNG pictures in a PDF without holding the page (P-1438): jsPDF unpacks a picture, parts its transparency and packs it again in one
 * go, some 150 ms each. Here the browser's own streams unpack and pack beside the page, and the rows between them are taken a slice
 * at a time. A picture without transparency goes in as it is, since a PDF takes a PNG's packed rows. What this does not read (few
 * colours, sixteen bits, interlaced, no streams) is left to jsPDF. Nothing is sent.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/pdf-picture', [], () => {
    /** How long the page may be held (ms), looked at every so many rows. */
    const HOLD = 12; const ROWS = 16;
    /** The most pixels of a picture. */
    const MOST = 6e7;
    /** The name jsPDF knows these pictures by. */
    const KIND = 'DMPICTURE';
    /** The pictures made ready, by the key given to jsPDF in place of their bytes. @type {WeakMap<any, any>} */
    const ready = new WeakMap(); let count = 0;

    /** What a PNG says of itself, and its packed rows; null for one this does not read. @param {Uint8Array} b @returns {{width: number, height: number, alpha: boolean, rows: Uint8Array[]}|null} */
    function headOf(b) {
      if (b.length < 45 || [137, 80, 78, 71, 13, 10, 26, 10].some((v, i) => b[i] !== v)) return null;
      const view = new DataView(b.buffer, b.byteOffset, b.byteLength); const width = view.getUint32(16); const height = view.getUint32(20);
      const [depth, colour, , , interlaced] = b.subarray(24, 29);
      if (depth !== 8 || (colour !== 2 && colour !== 6) || interlaced || !width || !height || width * height > MOST) return null;
      const rows = [];
      for (let at = 8; at + 12 <= b.length;) {
        const size = view.getUint32(at); const type = String.fromCharCode(...b.subarray(at + 4, at + 8)); if (at + 12 + size > b.length) return null;
        // One colour that is seen through is jsPDF's to read.
        if (type === 'tRNS') return null;
        if (type === 'IDAT') rows.push(b.subarray(at + 8, at + 8 + size)); else if (type === 'IEND') break;
        at += 12 + size;
      }
      return rows.length ? { width, height, alpha: colour === 6, rows } : null;
    }
    /** Bytes as jsPDF holds a stream: a sign a byte. @param {Uint8Array[]} parts @param {() => Promise<void>} rest */
    async function textOf(parts, rest) {
      const out = []; for (const p of parts) for (let i = 0; i < p.length; i += 8192) { out.push(String.fromCharCode.apply(null, /** @type {any} */ (p.subarray(i, i + 8192)))); if (i % 65536 === 0) await rest(); }
      return out.join('');
    }
    /** A stream of the browser's that packs: put(bytes) and end(), which gives the packed bytes. */
    function packer() {
      const s = new CompressionStream('deflate'); const into = s.writable.getWriter(); const parts = /** @type {Uint8Array[]} */ ([]);
      const done = (async () => { const out = s.readable.getReader(); for (;;) { const got = await out.read(); if (got.done) return parts; parts.push(got.value); } })(); done.catch(() => {});
      return { put: (/** @type {Uint8Array} */ b) => into.write(/** @type {any} */ (b)), end: async () => { await into.close(); return done; } };
    }
    /** The rows of a picture with transparency as colours and transparency apart, each row told by the one above it. @param {{width: number, height: number, rows: Uint8Array[]}} p @param {() => Promise<void>} rest */
    async function parted(p, rest) {
      const { width, height } = p; const line = width * 4; const colours = packer(); const alphas = packer(); let clear = false;
      let above = new Uint8Array(line); let row = new Uint8Array(line); let filter = -1; let at = 0; let y = 0; let held = 0;
      let rgb = new Uint8Array(ROWS * (width * 3 + 1)); let see = new Uint8Array(ROWS * (width + 1));
      const flush = async () => { if (!held) return; const [a, b] = [rgb.subarray(0, held * (width * 3 + 1)), see.subarray(0, held * (width + 1))]; rgb = new Uint8Array(rgb.length); see = new Uint8Array(see.length); held = 0; await Promise.all([colours.put(a), alphas.put(b)]); await rest(); };
      const take = () => {
        if (filter > 4) throw new Error('png');
        for (let i = 0; i < line; i++) {
          const a = i > 3 ? row[i - 4] : 0; const b = above[i]; let add = 0;
          if (filter === 1) add = a; else if (filter === 2) add = b; else if (filter === 3) add = (a + b) >> 1;
          else if (filter === 4) { const c = i > 3 ? above[i - 4] : 0; const [u, v, w] = [Math.abs(b - c), Math.abs(a - c), Math.abs(a + b - 2 * c)]; add = u <= v && u <= w ? a : v <= w ? b : c; }
          row[i] += add;
        }
        let to = held * (width * 3 + 1); let up = held * (width + 1); rgb[to++] = 2; see[up++] = 2;
        for (let i = 0; i < line; i += 4) { rgb[to++] = row[i] - above[i]; rgb[to++] = row[i + 1] - above[i + 1]; rgb[to++] = row[i + 2] - above[i + 2]; see[up++] = row[i + 3] - above[i + 3]; if (row[i + 3] !== 255) clear = true; }
        [above, row] = [row, above]; held++; y++; filter = -1; at = 0;
      };
      const s = new DecompressionStream('deflate'); const into = s.writable.getWriter(); const out = s.readable.getReader();
      const feed = (async () => { for (const b of p.rows) await into.write(/** @type {any} */ (b)); await into.close(); })(); feed.catch(() => {});
      for (;;) {
        const { done, value } = await out.read(); if (done) break;
        for (let i = 0; i < value.length && y < height;) {
          if (filter < 0) { filter = value[i++]; continue; }
          const n = Math.min(line - at, value.length - i); row.set(value.subarray(i, i + n), at); at += n; i += n;
          if (at === line) { take(); if (held === ROWS) await flush(); }
        }
      }
      await feed; if (y < height) throw new Error('png'); await flush();
      const [colour, alpha] = await Promise.all([colours.end(), alphas.end()]); return { colour, alpha: clear ? alpha : null };
    }
    /** A picture as jsPDF keeps one, its rows packed; null when it is jsPDF's to read. @param {Uint8Array} png @returns {Promise<any|null>} */
    async function prepare(png) {
      if (typeof DecompressionStream !== 'function' || typeof CompressionStream !== 'function') return null;
      const head = headOf(png); if (!head) return null;
      let begun = performance.now(); const rest = async () => { if (performance.now() - begun < HOLD) return; await new Promise((resolve) => setTimeout(resolve, 0)); begun = performance.now(); };
      try {
        const got = head.alpha ? await parted(head, rest) : { colour: head.rows, alpha: null };
        return Object.assign({ data: await textOf(got.colour, rest), filter: 'FlateDecode', predictor: 15, decodeParameters: `/Predictor 15 /Colors 3 /BitsPerComponent 8 /Columns ${head.width}`, width: head.width, height: head.height, bitsPerComponent: 8, colorSpace: 'DeviceRGB' },
          got.alpha ? { sMask: await textOf(got.alpha, rest), sMaskBitsPerComponent: 8 } : {});
      } catch (err) { D.log('pdf-picture', err); return null; }
    }
    /**
     * Makes a picture ready and gives what draws it at a place of the page, once, at once. @param {any} doc jsPDF's document @param {ArrayBuffer|Uint8Array} png
     * @returns {Promise<(x: number, y: number, w: number, h: number) => void>}
     */
    async function drawer(doc, png) {
      const bytes = png instanceof Uint8Array ? png : new Uint8Array(png); const made = await prepare(bytes);
      if (!made) return (x, y, w, h) => doc.addImage(bytes, 'PNG', x, y, w, h);
      const { API } = globalThis.jspdf.jsPDF; const kind = 'process' + KIND;
      // jsPDF asks its API whether it knows the kind and the document for how: a document made before has only what the API had then.
      const read = (/** @type {any} */ key, /** @type {number} */ index, /** @type {string} */ alias) => Object.assign({ index, alias }, ready.get(key));
      if (!API[kind]) API[kind] = read; if (!doc[kind]) doc[kind] = read;
      const key = new Uint8Array(1); ready.set(key, made); const alias = `${KIND}${++count}`;
      return (x, y, w, h) => doc.addImage(key, KIND, x, y, w, h, alias);
    }
    return { headOf, prepare, drawer };
  });
})();
