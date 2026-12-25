// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Archives whose contents the app does not know by their name (PLAN 12 c): a ZIP's entries listed from its central directory and
 * unpacked one at a time, and a gzip file unpacked whole, both through the browser's DecompressionStream so that the page is never
 * held (deflate-raw for a ZIP entry, gzip for a .gz). An entry or a file is a File with the name it had in the archive (`dmPath`
 * holds its path under the archive's name, so that a shapefile's or a MIF's parts still find one another). Guards: an entry larger
 * than `limits.entry`, more than `limits.total` unpacked from one archive and more than `limits.entries` entries are left out with
 * their reason; ZIP64, encrypted entries and other methods than stored and deflate are not read. Without DecompressionStream the
 * error says so. io/import-pipeline decides which entries are unpacked (those the app reads) and sorts them as a folder.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('io/archive', [], () => {
    const limits = { entry: 200 * 1024 * 1024, total: 500 * 1024 * 1024, entries: 2000 };
    /** The common letters of the DOS code pages (437 and 850) that ZIP names without the UTF-8 flag use, for Nordic names. */
    const DOS = { 0x81: 'ü', 0x82: 'é', 0x84: 'ä', 0x86: 'å', 0x8e: 'Ä', 0x8f: 'Å', 0x90: 'É', 0x91: 'æ', 0x92: 'Æ', 0x94: 'ö', 0x99: 'Ö', 0x9a: 'Ü', 0x9b: 'ø', 0x9d: 'Ø', 0xe1: 'ß' };
    const u16 = (b, i) => b[i] | (b[i + 1] << 8);
    const u32 = (b, i) => (b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] << 24)) >>> 0;
    const bytesOf = async (file, from, to) => new Uint8Array(await file.slice(from, to).arrayBuffer());
    const mb = (n) => (n >= 1048576 ? Math.round(n / 1048576) + ' MB' : Math.ceil(n / 1024) + ' kB');
    /** Whether the browser unpacks streams. */
    const canUnpack = () => typeof DecompressionStream === 'function';

    function nameOf(raw, utf8) {
      if (utf8) return new TextDecoder('utf-8').decode(raw);
      try { return new TextDecoder('utf-8', { fatal: true }).decode(raw); } catch (_err) { return Array.from(raw, (c) => (c < 0x80 ? String.fromCharCode(c) : DOS[c] || '_')).join(''); }
    }
    /**
     * A ZIP's entries from its central directory: path, sizes, method, whether encrypted, where its local header is.
     * @param {Blob} file @returns {Promise<Array<{path: string, size: number, compressed: number, method: number, encrypted: boolean, offset: number}>>}
     */
    async function entries(file) {
      const size = file.size;
      const tail = await bytesOf(file, Math.max(0, size - 65557), size);
      for (let i = tail.length - 22; i >= 0; i--) {
        if (u32(tail, i) !== 0x06054b50) continue;
        const count = u16(tail, i + 10); const cdSize = u32(tail, i + 12); const cdOffset = u32(tail, i + 16);
        if (count === 0xffff || cdSize === 0xffffffff || cdOffset === 0xffffffff) throw new Error(D.t('import.err.zip.zip64'));
        if (cdOffset + cdSize > size) throw new Error(D.t('import.err.zip'));
        const cd = await bytesOf(file, cdOffset, cdOffset + cdSize);
        const out = [];
        for (let p = 0; p + 46 <= cd.length && u32(cd, p) === 0x02014b50;) {
          const flags = u16(cd, p + 8); const nameLen = u16(cd, p + 28); const extra = u16(cd, p + 30); const comment = u16(cd, p + 32);
          out.push({ path: nameOf(cd.subarray(p + 46, p + 46 + nameLen), (flags & 0x800) !== 0), size: u32(cd, p + 24), compressed: u32(cd, p + 20), method: u16(cd, p + 10), encrypted: (flags & 1) !== 0, offset: u32(cd, p + 42) });
          p += 46 + nameLen + extra + comment;
        }
        return out;
      }
      throw new Error(D.t('import.err.zip'));
    }
    /** A stream that errors once more than `max` bytes have passed, and says so in `state.over` (the error the reader sees differs). */
    function capped(max, message, state = { over: false }) {
      let seen = 0;
      return new TransformStream({ transform(chunk, controller) { seen += chunk.byteLength; if (seen > max) { state.over = true; controller.error(new Error(message)); } else controller.enqueue(chunk); } });
    }
    /**
     * One entry of a ZIP as a File, unpacked without holding the page.
     * @param {Blob} file the ZIP @param {{path: string, size: number, compressed: number, method: number, encrypted: boolean, offset: number}} entry
     * @param {string} [base] the archive's name, which `dmPath` starts with @returns {Promise<File>}
     */
    async function entryFile(file, entry, base = '') {
      if (entry.encrypted) throw new Error(D.t('import.err.zip.encrypted', { name: entry.path }));
      if (entry.method !== 0 && entry.method !== 8) throw new Error(D.t('import.err.zip.method', { name: entry.path }));
      const head = await bytesOf(file, entry.offset, entry.offset + 30);
      if (u32(head, 0) !== 0x04034b50) throw new Error(D.t('import.err.zip'));
      const start = entry.offset + 30 + u16(head, 26) + u16(head, 28);
      const packed = file.slice(start, start + entry.compressed);
      let blob = packed;
      if (entry.method === 8) {
        if (!canUnpack()) throw new Error(D.t('import.err.unpack'));
        blob = await new Response(packed.stream().pipeThrough(new DecompressionStream('deflate-raw')).pipeThrough(capped(entry.size, D.t('import.err.zip')))).blob();
      }
      const name = entry.path.split('/').pop() || entry.path;
      const out = new File([blob], name);
      /** @type {any} */ (out).dmPath = base ? `${base}/${entry.path}` : entry.path;
      return out;
    }
    /**
     * The first bytes of a ZIP's entry as text (UTF-8), without unpacking the rest: what its contents are told by.
     * @param {Blob} file @param {{path: string, size: number, compressed: number, method: number, encrypted: boolean, offset: number}} entry @param {number} [max] @returns {Promise<string>}
     */
    async function entryHead(file, entry, max = 8192) {
      if (entry.encrypted || (entry.method !== 0 && entry.method !== 8) || (entry.method === 8 && !canUnpack())) return '';
      const head = await bytesOf(file, entry.offset, entry.offset + 30);
      if (u32(head, 0) !== 0x04034b50) return '';
      const start = entry.offset + 30 + u16(head, 26) + u16(head, 28);
      const packed = file.slice(start, start + entry.compressed);
      if (entry.method === 0) return new TextDecoder('utf-8').decode(await packed.slice(0, max).arrayBuffer());
      const reader = packed.stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
      const decoder = new TextDecoder('utf-8'); let text = ''; let seen = 0;
      while (seen < max) { const { done, value } = await reader.read(); if (done) break; const part = value.subarray(0, max - seen); seen += part.length; text += decoder.decode(part, { stream: true }); }
      reader.cancel().catch(() => {});
      return text;
    }
    /**
     * A gzip file unpacked: the file inside under the name without `.gz` (`.tgz` becomes `.tar`), at most `limits.entry` of it.
     * @param {File} file @returns {Promise<File>}
     */
    async function gunzip(file) {
      if (!canUnpack()) throw new Error(D.t('import.err.unpack'));
      const name = String(file.name || '').replace(/\.tgz$/i, '.tar').replace(/\.gz$/i, '') || D.t('datasets.default.name');
      const tooLarge = D.t('import.err.gz.large', { max: mb(limits.entry) });
      const state = { over: false };
      let blob;
      try {
        blob = await new Response(file.stream().pipeThrough(new DecompressionStream('gzip')).pipeThrough(capped(limits.entry, tooLarge, state))).blob();
      } catch (err) {
        if (state.over) throw new Error(tooLarge);
        D.log('archive', err);
        throw new Error(D.t('import.err.gz', { name: file.name }));
      }
      const out = new File([blob], name, { lastModified: file.lastModified });
      const path = /** @type {any} */ (file).dmPath;
      if (path) /** @type {any} */ (out).dmPath = String(path).replace(/\.tgz$/i, '.tar').replace(/\.gz$/i, '');
      return out;
    }
    /** Whether a file starts as gzip (1f 8b). @param {Blob} file */
    const isGzip = async (file) => { const b = await bytesOf(file, 0, 2); return b[0] === 0x1f && b[1] === 0x8b; };

    /**
     * The entries of a ZIP that are to be unpacked, and those left out with their reason (`dir` entries and the Mac's own files are
     * passed over without a word): `size` over the entry limit, `total` once the archive's limit is reached, `many` over the count,
     * `encrypted`, `method` (another than stored or deflate) and `unread` where `wanted` says no.
     * @param {Array<any>} list entries() @param {(path: string) => boolean} wanted
     */
    function choose(list, wanted) {
      const take = []; const left = []; let total = 0;
      for (const e of list) {
        if (/\/$/.test(e.path) || /(^|\/)__MACOSX\//.test(e.path) || /(^|\/)\._/.test(e.path) || /(^|\/)(thumbs\.db|desktop\.ini|\.ds_store)$/i.test(e.path)) continue;
        const reason = e.encrypted ? 'encrypted' : (e.method !== 0 && e.method !== 8) ? 'method' : !wanted(e.path) ? 'unread'
          : take.length >= limits.entries ? 'many' : e.size > limits.entry ? 'size' : total + e.size > limits.total ? 'total' : '';
        if (reason) { left.push({ name: e.path, reason }); continue; }
        total += e.size;
        take.push(e);
      }
      return { take, left, total };
    }

    return { limits, canUnpack, entries, entryFile, entryHead, gunzip, isGzip, choose };
  });
})();
