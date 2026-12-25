// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What a Word, OpenDocument, RTF or PDF file holds beside its text (P-1704, P-1709, P-1727): comments, tracked changes and the names of those who made them or wrote the file, counted for the
 * review before sharing, where the files of a dataset go along as they are. Nothing is changed. The Word file's parts are read as text
 * and counted; a PDF is opened by the app's reader, which loads with the first one.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/file-marks', ['platform/storage/zip', 'platform/turns'], (zip, turns) => {
    /** The most that is looked through at a time: more are told as not looked through. */
    const MOST = { files: 40, bytes: 80 * 1024 * 1024, pages: 300 };
    const PART = /^(?:word\/(?:document|header\d*|footer\d*|footnotes|endnotes|comments)|docProps\/core|content|styles|meta)\.xml$/i;
    const WROTE = /<(?:[\w.-]+:)?(?:creator|lastModifiedBy)(?:\s[^>]*)?>([^<]+)</g;
    const CHANGE = /<(?:[\w.-]+:)?(?:ins|del|moveFrom|moveTo|rPrChange|pPrChange|sectPrChange|tblPrChange|trPrChange|tcPrChange|cellIns|cellDel|cellMerge)\s[^>]*?(?:[\w.-]+:)?author\s*=/g;
    const AUTHOR = /[\s:]author\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
    /** @param {string} name @returns {boolean} whether the file is of a sort that is looked through */
    const reads = (name) => /\.(docx?|docm|dotx?|dotm|odt|ott|rtf|pdf)$/i.test(name);
    const plain = (s) => s.replace(/&(amp|lt|gt|quot|apos);/g, (_all, e) => ({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" })[e]).trim();
    /** An RTF file: its comments, the changes it marks, and the names in its lists of writers. @param {Uint8Array} bytes */
    function rtf(bytes) {
      const s = new TextDecoder('windows-1252').decode(bytes); if (!/^\s*\{\\rtf/.test(s)) throw new Error('no text'); const names = new Set(); const byte = new TextDecoder('windows-1252');
      const add = (x) => { const v = x.replace(/\\u(-?\d+) ?(?:\\'[0-9a-f]{2}|\?)?/gi, (_m, n) => String.fromCharCode(Number(n) & 0xffff)).replace(/\\'([0-9a-f]{2})/gi, (_m, h) => byte.decode(Uint8Array.of(parseInt(h, 16)))).replace(/\\[a-z]+-?\d* ?|[{}]/gi, '').replace(/;$/, '').trim(); if (v && v !== 'Unknown') names.add(v); };
      for (const m of s.matchAll(/\{(?:\\\*)?\\(?:atnauthor|author|operator)\b ?([^{}]*)\}/g)) add(m[1]); for (const m of s.matchAll(/\{\\\*\\revtbl\s*((?:\{[^{}]*\}\s*)*)\}/g)) for (const one of m[1].matchAll(/\{([^{}]*)\}/g)) add(one[1]);
      return { comments: (s.match(/\{\\\*\\annotation\b/g) || []).length, changes: (s.match(/\\(?:revised|deleted)(?![a-z0-9])/g) || []).length, names: Array.from(names), unread: false };
    }
    /** @param {string} name @param {Uint8Array} bytes @returns {Promise<{comments: number, changes: number, names: string[], unread: boolean}>} */
    async function look(name, bytes) {
      const names = new Set(); let comments = 0; let changes = 0;
      if (/\.pdf$/i.test(name)) {
        const pdf = D.require('engines/pdf'); const doc = await pdf.open(await turns.copy(bytes));
        try { const got = await pdf.remarks(doc, MOST.pages); const by = String((await pdf.metadata(doc)).author || '').trim(); return { comments: got.n, changes: 0, names: Array.from(new Set(got.names.concat(by || []))), unread: got.more }; } finally { doc.destroy(); }
      }
      if (/\.rtf$/i.test(name)) return rtf(bytes);
      const parts = await zip.readZip(bytes, { filter: (e) => PART.test(e.name) && e.originalSize < 64 * 1024 * 1024 }); if (!Object.keys(parts).some((n) => /^(?:word\/|content\.xml$)/i.test(n))) throw new Error('no text');
      for (const [part, own] of Object.entries(parts)) {
        await turns.next(); const xml = zip.text(own);
        if (!part.includes('/')) {
          // OpenDocument keeps each change apart from the text, and names the writers in the file's facts.
          comments += (xml.match(/<office:annotation[\s>]/g) || []).length; changes += (xml.match(/<text:changed-region[\s>]/g) || []).length; for (const m of xml.matchAll(/<(?:dc:creator|meta:initial-creator|meta:printed-by)>([^<]+)</g)) if (plain(m[1])) names.add(plain(m[1])); continue;
        }
        if (/comments\.xml$/i.test(part)) comments += (xml.match(/<(?:[\w.-]+:)?comment\s/g) || []).length; else changes += (xml.match(CHANGE) || []).length;
        for (const m of Array.from(xml.matchAll(AUTHOR)).concat(/core\.xml$/i.test(part) ? Array.from(xml.matchAll(WROTE)) : [])) { const who = plain(m[1] || m[2] || ''); if (who) names.add(who); }
      }
      return { comments, changes, names: Array.from(names), unread: false };
    }
    /**
     * Several files together. @param {Array<{name: string, size: number, read: () => Promise<Uint8Array|null>}>} files
     * @returns {Promise<{comments: number, changes: number, names: string[], files: string[], unread: number}>} files: those that hold any
     */
    async function lookAll(files) {
      const out = { comments: 0, changes: 0, names: /** @type {string[]} */ ([]), files: /** @type {string[]} */ ([]), unread: 0 }; let size = 0; let n = 0;
      for (const f of files.filter((x) => reads(x.name))) {
        if (n >= MOST.files || size + f.size > MOST.bytes) { out.unread++; continue; }
        n++; size += f.size;
        try {
          const bytes = await f.read(); if (!bytes) { out.unread++; continue; } const got = await look(f.name, bytes); if (got.unread) out.unread++;
          if (!got.comments && !got.changes && !got.names.length) continue; out.comments += got.comments; out.changes += got.changes; out.files.push(f.name); for (const x of got.names) if (!out.names.includes(x)) out.names.push(x);
        } catch (err) { D.log('file-marks', f.name, err); out.unread++; }
      }
      return out;
    }
    return { MOST, reads, look, lookAll };
  });
})();
