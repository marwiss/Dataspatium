// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A file that is to follow a detailed plan's website (P-1480), looked through before it may: its sort by its first bytes, whether it is the
 * fastighetsförteckning, which plan- och bygglagen 5 kap. 13 and 21 §§ keep off the website (data/plan-papers), and what it shows of
 * personal data, as the review before sharing looks for it (data/share-scan). A file whose text cannot be read is told as unread, for a
 * person to look at. Nothing is fetched and the file is not changed here.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('docgen/plan-web-papers', ['data/plan-papers', 'data/share-scan', 'docgen/word-html', 'docgen/word-clean', 'platform/storage/zip'], (papers, shareScan, word, wordClean, zip) => {
    /** OpenDocument says what it is in its first, unpacked file. */
    const isOdt = (bytes) => new TextDecoder('latin1').decode(bytes.subarray(30, 90)).startsWith('mimetypeapplication/vnd.oasis.opendocument.text');
    /** Who a Word file says wrote it and changed it last. @param {Uint8Array} bytes */
    async function writersOf(bytes) {
      const part = (await zip.readZip(bytes, { filter: (e) => e.name === 'docProps/core.xml' && e.originalSize < 1e6 }))['docProps/core.xml']; if (!part) return '';
      const xml = new DOMParser().parseFromString(new TextDecoder().decode(part), 'application/xml');
      return Array.from(new Set(['creator', 'lastModifiedBy'].flatMap((n) => Array.from(xml.getElementsByTagNameNS('*', n)).map((e) => String(e.textContent).trim())).filter(Boolean))).join(', ');
    }
    const MAX = 60 * 1024 * 1024;
    /** What may follow, by the file's first bytes. */
    const SORTS = [['pdf', [0x25, 0x50, 0x44, 0x46]], ['docx', [0x50, 0x4b, 0x03, 0x04]], ['png', [0x89, 0x50, 0x4e, 0x47]], ['jpg', [0xff, 0xd8, 0xff]]];
    /** Paragraphs under a heading from which it is a chapter with a list, not a line that names one. */
    const UNDER = 8;
    /** The text of a file as lines, a heading with something under it marked. @param {string} ending @param {Uint8Array} bytes @returns {Promise<{lines: Array<{text: string, heading?: boolean, body?: boolean}>, texts: string[], author: string, writers?: string, unread: boolean, cleaned?: any, remarks?: any}>} */
    async function textOf(ending, bytes) {
      if (ending === 'docx') {
        const doc = await word.read(bytes); const texts = word.textsOf(doc);
        const lines = doc.parts.flatMap((p) => { const table = p.blocks.some((b) => b.kind === 'table'); const own = p.title ? [{ text: p.title, heading: true, body: table || p.blocks.length > UNDER }] : []; return own.concat(p.blocks.filter((b) => b.kind === 'p').map((b) => ({ text: word.textsOf({ parts: [Object.assign({}, p, { title: '', blocks: [b] })], notes: new Map(), pictures: new Map(), skipped: 0 }).join(' ') }))); });
        return { lines, texts, author: '', writers: await writersOf(bytes), unread: !texts.length, cleaned: await wordClean.clean(bytes) };
      }
      if (ending === 'odt') {
        await D.ensure(['import']); const parts = await zip.readZip(bytes, { filter: (e) => e.name === 'content.xml' && e.originalSize < MAX }); const all = D.require('io/importers/documents').odtParagraphs(parts).paragraphs;
        return { lines: all.map((x) => ({ text: x.text, heading: x.heading })), texts: all.map((x) => x.text), author: '', unread: !all.length, cleaned: await wordClean.clean(bytes) };
      }
      if (ending !== 'pdf') return { lines: [], texts: [], author: '', unread: true };
      const pdf = /** @type {any} */ (D.require('engines/pdf')); const doc = await pdf.open(await D.require('platform/turns').copy(bytes));
      try {
        const pages = await pdf.extract(doc); const all = pages.flatMap((p) => p.paragraphs); const lines = [];
        all.forEach((x, i) => { let n = 0; while (x.heading && all[i + 1 + n] && !all[i + 1 + n].heading) n++; lines.push({ text: x.text, heading: x.heading, body: n >= UNDER }); });
        return { lines, texts: all.map((x) => x.text), author: String((await pdf.metadata(doc)).author || ''), remarks: await pdf.remarks(doc), unread: pages.some((p) => !p.paragraphs.length) };
      } finally { doc.destroy(); }
    }
    /**
     * @param {File} file @param {{odt?: boolean}} [o] odt: a file in OpenDocument may go along too @returns {Promise<{name: string, bytes: Uint8Array|null, ending: string, stop: ''|'large'|'kind'|'list'|'broken', found: number, guess?: number, author: string, writers: string, unread: boolean, cleaned: any, remarks: number}>}
     *   stop: why it may not follow; cleaned: the copy of a Word file that goes along (docgen/word-clean); remarks: how many a PDF has; found: paragraphs with what looks like personal data; author: who a PDF says made it; writers: who a Word file says wrote it, which the website takes out of it; unread: a page or the whole has no text to read
     */
    async function look(file, o = {}) {
      const no = (stop) => ({ name: file.name, bytes: null, ending: '', stop, found: 0, author: '', writers: '', unread: false, cleaned: null, remarks: 0 });
      if (papers.isOwnersList(file.name)) return no('list');
      if (file.size > MAX) return no('large');
      const bytes = new Uint8Array(await file.arrayBuffer()); const hit = SORTS.find(([, magic]) => /** @type {number[]} */ (magic).every((b, i) => bytes[i] === b)); if (!hit) return no((bytes[0] === 0xd0 && bytes[1] === 0xcf && (await wordClean.clean(bytes)).stop) || 'kind');
      const ending = hit[0] === 'docx' && isOdt(bytes) ? 'odt' : String(hit[0]); if (ending === 'odt' && !o.odt) return no('kind'); let t; try { t = await textOf(ending, bytes); } catch (err) { D.log('plan-web', 'a paper could not be read', err); return no('broken'); }
      if (papers.isOwnersList(file.name, t.lines)) return no('list');
      const found = await shareScan.personalTexts(Object.fromEntries(t.texts.concat(t.cleaned ? t.cleaned.beside : []).map((x, i) => [String(i), x])));
      return { name: file.name, bytes, ending, stop: '', found: found.length, guess: found.guess, author: t.author.trim(), writers: t.writers || '', unread: t.unread, cleaned: t.cleaned || null, remarks: t.remarks ? t.remarks.n : 0 };
    }
    return { MAX, look };
  });
})();
