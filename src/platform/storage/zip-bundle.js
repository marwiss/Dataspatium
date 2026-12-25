// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * ZIP creation and extraction with fflate. Used for workspace backups and `.dataspatium.zip` bundles.
 * A large archive is packed by the browser's own compression outside the page (P-440), where the browser has it.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('platform/storage/zip', ['platform/turns'], (turns) => {
    async function lib() {
      await D.assets.loadVendorScript('vendor/fflate/fflate.min.js');
      return /** @type {any} */ (globalThis).fflate;
    }
    /** From this many bytes an archive is packed outside the page. */
    const LARGE = 1000000;
    const canDeflate = (() => { try { return !!new /** @type {any} */ (globalThis).CompressionStream('deflate-raw'); } catch (_err) { return false; } })();
    /** @type {Uint32Array|null} */ let table = null;
    /** The CRC-32 of a file, read a megabyte at a time and in turns. @param {Blob} file @returns {Promise<number>} */
    async function crcOf(file) {
      if (!table) { table = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xEDB88320 : c >>> 1; table[n] = c; } }
      const turn = turns.pace(); const t = table; let c = -1;
      for (let from = 0; from < file.size; from += 1048576) {
        const bytes = new Uint8Array(await file.slice(from, from + 1048576).arrayBuffer());
        for (let i = 0; i < bytes.length; i++) c = t[(c ^ bytes[i]) & 255] ^ (c >>> 8);
        if (turn.due()) await turn.rest();
      }
      return (c ^ -1) >>> 0;
    }
    /**
     * A ZIP of large files: each packed by the browser (or stored, at level 0 and when packing gains nothing), with the local
     * headers and the central directory of the format (APPNOTE 4.3), names in UTF-8. Below four gigabytes, as fflate's.
     * The files are never whole in the page's memory. Each is made a Blob in its own turn: hundreds of them at once hold the page (P-1693).
     * @param {Record<string, Blob|Uint8Array>} input @param {number} level @param {string[]} [stored] those that are not packed @returns {Promise<Blob>}
     */
    async function packed(input, level, stored = []) {
      const now = new Date(); const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
      const date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
      const parts = []; const central = []; let at = 0; let n = 0; let size = 0;
      for (const [path, given] of Object.entries(input)) {
        const file = given instanceof Blob ? given : await turns.blob(given); const name = new TextEncoder().encode(path); const crc = await crcOf(file);
        let body = file;
        if (level !== 0 && file.size && !stored.includes(path)) {
          // Handed over a little at a time: some browsers pack on the page's own thread, a whole piece at once.
          const turn = turns.pace(); const whole = file; let from = 0; const source = new ReadableStream({ async pull(to) { if (turn.due()) await turn.rest(); if (from >= whole.size) { to.close(); return; } to.enqueue(new Uint8Array(await whole.slice(from, from + 131072).arrayBuffer())); from += 131072; } }, { highWaterMark: 1 });
          const stream = source.pipeThrough(new /** @type {any} */ (globalThis).CompressionStream('deflate-raw'));
          const small = await new Response(stream).blob();
          if (small.size < file.size) body = small;
        }
        // The fields the two headers share: version, flags (UTF-8), method, time, date, CRC, the two sizes, the name's length.
        const shared = (view, o) => {
          view.setUint16(o, 20, true); view.setUint16(o + 2, 0x0800, true); view.setUint16(o + 4, body === file ? 0 : 8, true); view.setUint16(o + 6, time, true); view.setUint16(o + 8, date, true);
          view.setUint32(o + 10, crc, true); view.setUint32(o + 14, body.size, true); view.setUint32(o + 18, file.size, true); view.setUint16(o + 22, name.length, true);
        };
        const local = new DataView(new ArrayBuffer(30)); local.setUint32(0, 0x04034b50, true); shared(local, 4);
        const entry = new DataView(new ArrayBuffer(46)); entry.setUint32(0, 0x02014b50, true); entry.setUint16(4, 20, true); shared(entry, 6); entry.setUint32(42, at, true);
        parts.push(local, name, body); central.push(entry, name);
        at += 30 + name.length + body.size; size += 46 + name.length; n++;
      }
      if (at + size > 0xfffffffe || n > 0xfffe) throw new Error('ZIP: too large');
      const end = new DataView(new ArrayBuffer(22)); end.setUint32(0, 0x06054b50, true); end.setUint16(8, n, true); end.setUint16(10, n, true); end.setUint32(12, size, true); end.setUint32(16, at, true);
      return new Blob(/** @type {any[]} */ ([...parts, ...central, end]), { type: 'application/zip' });
    }
    /**
     * @param {Record<string, Uint8Array|ArrayBuffer|Blob|string>} files path -> content
     * @param {{level?: number, stored?: string[]}} [options] stored: the files that are to stand unpacked, such as OpenDocument's mimetype
     * @returns {Promise<Blob>}
     */
    async function createZip(files, options = {}) {
      let total = 0; /** @type {Record<string, any>} */ const given = {};
      for (const [path, content] of Object.entries(files)) {
        given[path] = typeof content === 'string' ? new TextEncoder().encode(content) : content instanceof ArrayBuffer ? new Uint8Array(content) : content;
        total += given[path] instanceof Blob ? given[path].size : given[path].byteLength;
      }
      const level = options.level === undefined ? 6 : options.level;
      if (total >= LARGE && canDeflate) return packed(given, level, options.stored);
      /** @type {Record<string, any>} */ const input = {};
      for (const [path, x] of Object.entries(given)) { const own = await bytesOf(x); input[path] = options.stored && options.stored.includes(path) ? [own, { level: 0 }] : own; }
      const zipped = (await lib()).zipSync(input, { level });
      return new Blob([zipped], { type: 'application/zip' });
    }
    const bytesOf = async (source) => (source instanceof Uint8Array ? source : new Uint8Array(source instanceof Blob ? await source.arrayBuffer() : source));
    /**
     * The entries of a ZIP, or only those `options.filter` keeps (it sees each entry's name and sizes before it is unpacked).
     * @param {Blob|ArrayBuffer|Uint8Array} source
     * @param {{filter?: (entry: {name: string, size: number, originalSize: number}) => boolean}} [options]
     * @returns {Promise<Record<string, Uint8Array>>} path -> bytes
     */
    async function readZip(source, options = {}) {
      const f = await lib();
      const bytes = await bytesOf(source);
      return options.filter ? f.unzipSync(bytes, { filter: options.filter }) : f.unzipSync(bytes);
    }
    /**
     * The names and sizes of a ZIP's entries, without unpacking any.
     * @param {Blob|ArrayBuffer|Uint8Array} source @returns {Promise<Array<{name: string, size: number, compressed: number}>>}
     */
    async function listZip(source) {
      const f = await lib();
      const out = [];
      f.unzipSync(await bytesOf(source), { filter: (e) => { out.push({ name: e.name, size: e.originalSize, compressed: e.size }); return false; } });
      return out;
    }
    function text(bytes) { return new TextDecoder().decode(bytes); }
    return { createZip, readZip, listZip, text };
  });
})();
