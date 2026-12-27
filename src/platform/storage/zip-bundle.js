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
    /** An archive's central directory: each entry with its place and its own piece of the directory. @param {Blob} zip */
    async function directory(zip) {
      const from = Math.max(0, zip.size - 65557); const tail = new DataView(await zip.slice(from).arrayBuffer()); let at = tail.byteLength - 22; while (at >= 0 && tail.getUint32(at, true) !== 0x06054b50) at--; if (at < 0) throw new Error('ZIP: no directory');
      const count = tail.getUint16(at + 10, true); const size = tail.getUint32(at + 12, true); const start = tail.getUint32(at + 16, true); if (count === 0xffff || start === 0xffffffff || size === 0xffffffff) throw new Error('ZIP: too large');
      const dir = new Uint8Array(await zip.slice(start, start + size).arrayBuffer()); const view = new DataView(dir.buffer); const list = []; let p = 0;
      for (let i = 0; i < count; i++) { if (view.getUint32(p, true) !== 0x02014b50) throw new Error('ZIP: broken directory'); const n = view.getUint16(p + 28, true); const length = 46 + n + view.getUint16(p + 30, true) + view.getUint16(p + 32, true); list.push({ name: dir.slice(p + 46, p + 46 + n), offset: view.getUint32(p + 42, true), head: dir.slice(p, p + length) }); p += length; }
      return { list, start, comment: zip.slice(from + at + 22) };
    }
    /**
     * An archive with one of its files written anew (P-2792): every other entry, also one the app cannot unpack, is copied as it is
     * packed, and nothing is left of the file that was there. @param {Blob} zip @param {string} path as it stands in the archive @param {Uint8Array} bytes @returns {Promise<Blob>}
     */
    async function replaceFile(zip, path, bytes) {
      const was = await directory(zip); const same = (/** @type {Uint8Array} */ raw) => { const s = new TextDecoder().decode(raw); return s === path || s.replace(/\\/g, '/').replace(/^(\.\/)+/, '') === path; }; const target = was.list.find((e) => same(e.name)); if (!target) throw new Error('ZIP: no such file');
      const one = await packed({ [path]: bytes }, 6); const now = await directory(one); const order = was.list.slice().sort((a, b) => a.offset - b.offset); const parts = []; const places = new Map(); let at = 0;
      order.forEach((e, i) => { const piece = e === target ? one.slice(0, now.start) : zip.slice(e.offset, i + 1 < order.length ? order[i + 1].offset : was.start); places.set(e, at); parts.push(piece); at += piece.size; });
      const heads = was.list.map((e) => { const head = (e === target ? now.list[0].head : e.head).slice(); new DataView(head.buffer).setUint32(42, places.get(e), true); return head; }); const size = heads.reduce((s, x) => s + x.length, 0); if (at + size > 0xfffffffe) throw new Error('ZIP: too large');
      const end = new DataView(new ArrayBuffer(22)); end.setUint32(0, 0x06054b50, true); end.setUint16(8, heads.length, true); end.setUint16(10, heads.length, true); end.setUint32(12, size, true); end.setUint32(16, at, true); end.setUint16(20, was.comment.size, true);
      return new Blob(/** @type {any[]} */ ([...parts, ...heads, end, was.comment]), { type: 'application/zip' });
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
     * fflate's own words ("invalid zip data") say nothing to a person: a file that is no whole ZIP is told of in the app's.
     * @template T @param {() => T} read @returns {T}
     */
    const whole = (read) => {
      try { return read(); } catch (err) {
        if (typeof (/** @type {any} */ (err) || {}).code !== 'number') throw err;
        console.warn('Dataspatium: ZIP', err); throw new Error(D.t('import.err.zip'));
      }
    };
    /**
     * How much one ZIP may become unpacked, in bytes (P-3225). Up to `free` nothing is asked: a small file with much alike in it packs well.
     * Above it the ZIP may become `ratio` times its own size: models, tables and datasets pack to a third or a thirtieth, so no real file is near.
     * `most` holds for any ZIP, as it is unpacked in the page's memory at once.
     */
    const limits = { free: 512 * 1024 * 1024, ratio: 100, most: 4 * 1024 * 1024 * 1024 };
    const words = (/** @type {number} */ n) => (n >= 1073741824 ? Math.round(n / 1073741824) + ' GB' : n >= 1048576 ? Math.round(n / 1048576) + ' MB' : Math.ceil(n / 1024) + ' kB');
    /**
     * Counts each entry just before it is unpacked and stops at the limit. fflate gives an entry exactly the room its header says and writes
     * nothing past it, so what is counted is what is used, also where the header is wrong. A stored entry takes its own size.
     * @param {number} packed the ZIP's own size @param {((entry: any) => boolean)|undefined} filter @returns {(entry: any) => boolean}
     */
    function counted(packed, filter) {
      const most = Math.min(limits.most, Math.max(limits.free, limits.ratio * packed)); let total = 0;
      return (e) => {
        if (filter && !filter(e)) return false;
        total += Math.max(e.originalSize, e.compression ? 0 : e.size);
        if (total > most) throw Object.assign(new Error(D.t('import.err.zip.large', { packed: words(packed), max: words(most) })), { tooLarge: true });
        return true;
      };
    }
    /**
     * The entries of a ZIP, or only those `options.filter` keeps (it sees each entry's name and sizes before it is unpacked). One that would
     * become larger than `limits` is not unpacked: the error has `tooLarge` and says so in words.
     * @param {Blob|ArrayBuffer|Uint8Array} source
     * @param {{filter?: (entry: {name: string, size: number, originalSize: number}) => boolean}} [options]
     * @returns {Promise<Record<string, Uint8Array>>} path -> bytes
     */
    async function readZip(source, options = {}) {
      const f = await lib();
      const bytes = await bytesOf(source);
      return whole(() => f.unzipSync(bytes, { filter: counted(bytes.byteLength, options.filter) }));
    }
    /**
     * The names and sizes of a ZIP's entries, without unpacking any.
     * @param {Blob|ArrayBuffer|Uint8Array} source @returns {Promise<Array<{name: string, size: number, compressed: number}>>}
     */
    async function listZip(source) {
      const f = await lib();
      const out = [];
      const bytes = await bytesOf(source);
      whole(() => f.unzipSync(bytes, { filter: (e) => { out.push({ name: e.name, size: e.originalSize, compressed: e.size }); return false; } }));
      return out;
    }
    function text(bytes) { return new TextDecoder().decode(bytes); }
    return { createZip, replaceFile, readZip, listZip, limits, text };
  });
})();
