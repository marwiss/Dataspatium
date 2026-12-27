// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * PDF reading with pdf.js 3.11 (the last build that ships as classic scripts). The display layer runs on the
 * main thread (DOM canvas, fonts through the FontFace API); the parsing runs in one of Dataspatium's own
 * shimmed classic Blob workers, into which the pdf.js worker build is imported: it then attaches itself to the
 * worker's message port, and pdf.js talks to it through `GlobalWorkerOptions.workerPort`. Standard fonts are
 * embedded assets that the worker fetches through the asset shim. No nested workers, no module workers.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;

  /** Runs inside the worker: loads the pdf.js worker build once the shim has delivered the assets. */
  function dataspatiumPdfWorker() {
    'use strict';
    var dm = self.__dataspatium;
    dm.ready.then(function () {
      importScripts('dataspatium-asset://pdfjs/pdf.worker.min.js');
      self.postMessage({ dmPdf: 'ready' });
    });
  }

  D.define('engines/pdf', [], () => {
    const FONTS = 'dataspatium-asset://pdfjs/standard_fonts/';
    /** @type {Promise<any>|null} */ let ready = null;
    /** @type {any} */ let worker = null;
    /** Documents being closed. @type {Promise<any>} */
    let closing = Promise.resolve();

    /** Load the display layer and start the worker (idempotent). Resolves with the pdfjsLib object. */
    function load() {
      if (ready) return ready;
      ready = (async () => {
        if (!globalThis.pdfjsLib) await D.assets.loadVendorScript('vendor/pdfjs/pdf.min.js');
        D.workers.provider('pdfjs', { initial: async () => ['pdfjs/pdf.worker.min.js'].concat(D.assets.names('pdfjs/standard_fonts/')) });
        worker = D.workers.create({ namespace: 'pdfjs', source: D.workers.functionSource(dataspatiumPdfWorker), name: 'pdf' });
        await new Promise((resolve, reject) => {
          worker.addEventListener('message', (ev) => { if (ev.data && ev.data.dmPdf === 'ready') resolve(undefined); });
          worker.onerror = (ev) => reject(new Error('PDF worker: ' + ((ev && ev.message) || 'error')));
          setTimeout(() => reject(new Error('PDF worker did not start')), 60000);
        });
        globalThis.pdfjsLib.GlobalWorkerOptions.workerPort = worker;
        return globalThis.pdfjsLib;
      })().catch((err) => { ready = null; throw err; });
      return ready;
    }

    /** Open a PDF from bytes. The returned document has numPages, getPage, getMetadata and destroy. */
    async function open(bytes) {
      const lib = await load();
      const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
      // All documents share one worker, and pdf.js refuses a new document while another is being closed.
      // Another document can start closing while this one waits, so look again until nothing is closing.
      for (let seen = null; seen !== closing;) { seen = closing; await seen; }
      const doc = await lib.getDocument({ data, standardFontDataUrl: FONTS, isEvalSupported: false }).promise.catch((/** @type {any} */ err) => {
        // pdf.js names its faults in English only: a locked and a damaged file are told of in the app's words, the rest as they are.
        const key = ({ PasswordException: 'import.err.locked', InvalidPDFException: 'import.err.broken' })[err && err.name];
        if (!key) throw err;
        console.warn('Dataspatium: PDF', err); throw new Error(D.t(key));
      });
      const destroy = doc.destroy.bind(doc);
      doc.destroy = () => {
        const done = destroy();
        closing = Promise.all([closing, done.catch(() => {})]);
        return done;
      };
      return doc;
    }

    /**
     * Paragraphs of one page from pdf.js text items: items become lines by their baseline, lines become
     * paragraphs when the vertical gap grows beyond the usual line distance; a line set in a clearly larger size
     * than the page's text is a heading.
     * @param {any[]} items `getTextContent().items`
     * @returns {Array<{text: string, heading: boolean}>}
     */
    function paragraphsOf(items) {
      const glyphs = items.filter((i) => i && typeof i.str === 'string' && i.str.trim() && Array.isArray(i.transform));
      if (!glyphs.length) return [];
      const lines = [];
      for (const it of glyphs) {
        const y = it.transform[5]; const x = it.transform[4]; const h = Math.abs(it.transform[3]) || it.height || 10;
        const line = lines.find((l) => Math.abs(l.y - y) <= Math.max(2, h * 0.4));
        if (line) line.items.push({ x, str: it.str, h, width: it.width || 0 });
        else lines.push({ y, items: [{ x, str: it.str, h, width: it.width || 0 }] });
      }
      lines.sort((a, b) => b.y - a.y);
      const heights = [];
      for (const l of lines) {
        l.items.sort((a, b) => a.x - b.x);
        let text = ''; let prevEnd = null;
        for (const it of l.items) {
          if (prevEnd !== null && it.x - prevEnd > it.h * 0.25 && !text.endsWith(' ') && !it.str.startsWith(' ')) text += ' ';
          text += it.str; prevEnd = it.x + it.width;
        }
        l.text = text.replace(/\s+/g, ' ').trim();
        l.h = l.items.reduce((m, it) => Math.max(m, it.h), 0);
        heights.push(l.h);
      }
      heights.sort((a, b) => a - b);
      const median = heights[Math.floor(heights.length / 2)] || 10;
      const out = [];
      let current = null; let prevY = null; let prevH = median;
      for (const l of lines) {
        const heading = l.h > median * 1.3 && l.text.length < 200;
        const gap = prevY === null ? 0 : prevY - l.y;
        const newBlock = !current || heading || current.heading || gap > Math.max(prevH, median) * 1.6;
        if (newBlock) { current = { text: l.text, heading }; out.push(current); }
        else current.text += (/-$/.test(current.text) ? '' : ' ') + l.text;
        prevY = l.y; prevH = l.h;
      }
      return out.filter((p) => p.text);
    }

    /**
     * Text of every page as paragraphs.
     * @param {any} doc @param {{last?: number, onProgress?: (info: {page: number, pages: number}) => void}} [options] `last`: no page after it
     * @returns {Promise<Array<{page: number, paragraphs: Array<{text: string, heading: boolean}>}>>}
     */
    async function extract(doc, options = {}) {
      const pages = [];
      for (let p = 1; p <= Math.min(doc.numPages, options.last || doc.numPages); p++) {
        const page = await doc.getPage(p);
        const content = await page.getTextContent();
        pages.push({ page: p, paragraphs: paragraphsOf(content.items) });
        page.cleanup();
        if (options.onProgress) options.onProgress({ page: p, pages: doc.numPages });
      }
      return pages;
    }

    /**
     * "D:20240601123000+02'00'" -> "2024-06-01T10:30:00.000Z", which is shown in the reader's own time (G695); without a time zone the
     * time as it stands, "2024-06-01 12:30:00"; the input when it is not a PDF date. @param {any} s @returns {string|null}
     */
    function pdfDate(s) {
      const m = /^D:(\d{4})(\d{2})?(\d{2})?(\d{2})?(\d{2})?(\d{2})?(?:(Z)|([+-])(\d{2})'?(\d{2})?)?/.exec(String(s || ''));
      if (!m) return s ? String(s) : null;
      if (m[4] && (m[7] || m[8])) {
        const at = Date.UTC(Number(m[1]), Number(m[2] || 1) - 1, Number(m[3] || 1), Number(m[4]), Number(m[5] || 0), Number(m[6] || 0));
        return new Date(at - (m[8] === '-' ? -1 : 1) * (Number(m[9] || 0) * 60 + Number(m[10] || 0)) * 60000).toISOString();
      }
      return `${m[1]}-${m[2] || '01'}-${m[3] || '01'}${m[4] ? ` ${m[4]}:${m[5] || '00'}:${m[6] || '00'}` : ''}`;
    }

    /** Title, author, subject, dates and producer from the document information dictionary. */
    async function metadata(doc) {
      let info = {};
      try { info = (await doc.getMetadata()).info || {}; } catch (_err) { info = {}; }
      return { title: info.Title || null, author: info.Author || null, subject: info.Subject || null, created: pdfDate(info.CreationDate), modified: pdfDate(info.ModDate), producer: info.Producer || info.Creator || null };
    }

    /**
     * The remarks set in a document: notes, marked and written text, stamps and drawn marks, with who made them. Links, form fields and the
     * frames that show a note's text are no remarks. @param {any} doc @param {number} [most] pages at the most
     * @returns {Promise<{n: number, names: string[], more: boolean}>} more: there are pages that were not looked through
     */
    async function remarks(doc, most = Infinity) {
      let n = 0; const names = new Set(); const last = Math.min(doc.numPages, most);
      for (let i = 1; i <= last; i++) {
        const page = await doc.getPage(i);
        for (const a of await page.getAnnotations()) { if (/^(Link|Widget|Popup|PrinterMark|TrapNet|Watermark)$/.test(a.subtype)) continue; n++; const who = String((a.titleObj && a.titleObj.str) || '').trim(); if (who) names.add(who); }
        if (page.cleanup) page.cleanup();
      }
      return { n, names: Array.from(names), more: doc.numPages > last };
    }

    /**
     * Draw a page into a canvas at the given width (CSS pixels; the device pixel ratio sharpens it).
     * @param {any} doc @param {number} pageNo @param {HTMLCanvasElement} canvas @param {{width?: number, scale?: number}} [options]
     */
    async function render(doc, pageNo, canvas, options = {}) {
      const page = await doc.getPage(pageNo);
      const base = page.getViewport({ scale: 1 });
      const scale = options.scale || (options.width ? options.width / base.width : 1.5);
      const dpr = Math.min(2, globalThis.devicePixelRatio || 1);
      const viewport = page.getViewport({ scale: scale * dpr });
      canvas.width = Math.ceil(viewport.width); canvas.height = Math.ceil(viewport.height);
      canvas.style.width = Math.ceil(viewport.width / dpr) + 'px'; canvas.style.height = Math.ceil(viewport.height / dpr) + 'px';
      await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
      return { width: viewport.width / dpr, height: viewport.height / dpr, pages: doc.numPages };
    }

    /** Widths of a text's letters for the place of a word in it: the page's own fonts are not asked, the proportions are near enough. @type {CanvasRenderingContext2D|null} */
    let measure = null;
    /** The share of a text's width that stands before letter `n`. @param {string} text @param {number} n */
    function shareAt(text, n) {
      if (n <= 0) return 0; if (n >= text.length) return 1;
      if (!measure) { measure = document.createElement('canvas').getContext('2d'); if (measure) measure.font = '20px sans-serif'; }
      const whole = measure ? measure.measureText(text).width : 0;
      return measure && whole > 0 ? Math.min(1, measure.measureText(text.slice(0, n)).width / whole) : n / text.length;
    }
    /**
     * Where words stand on a page (P-1337): the places of every hit, as shares of the page's width and height from its upper left
     * corner. A hit that goes on in the next piece of text has a place in each. A page without text, such as a scanned one, gives none.
     * @param {any} doc @param {number} pageNo @param {string[]} words whatever their case; a space in them is any space, also a new line
     * @returns {Promise<Array<{hit: number, x: number, y: number, w: number, h: number}>>}
     */
    async function find(doc, pageNo, words) {
      const wanted = words.map((w) => String(w || '').trim()).filter(Boolean).sort((a, b) => b.length - a.length).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+'));
      if (!wanted.length) return [];
      const page = await doc.getPage(pageNo); const view = page.getViewport({ scale: 1 }); const [a, b, c, d, e, f] = view.transform;
      const items = ((await page.getTextContent()).items || []).filter((/** @type {any} */ it) => typeof it.str === 'string');
      // The page's text in one, with where each piece begins in it. A word divided at the end of a line is not put together, as in the paragraphs.
      let text = ''; const pieces = [];
      for (const it of items) { if (it.str) pieces.push({ it, from: text.length }); text += it.str + (it.hasEOL && !/[-\s]$/.test(it.str) ? ' ' : ''); }
      const out = []; let hit = 0; let first = 0;
      for (const m of text.matchAll(new RegExp(wanted.join('|'), 'giu'))) {
        const from = m.index || 0; const to = from + m[0].length;
        while (first < pieces.length && pieces[first].from + pieces[first].it.str.length <= from) first++;
        for (let i = first; i < pieces.length && pieces[i].from < to; i++) {
          const { it, from: start } = pieces[i]; const [n0, n1] = [Math.max(0, from - start), Math.min(it.str.length, to - start)];
          if (!(n1 > n0) || !it.str.slice(n0, n1).trim()) continue;
          const [ta, tb, tc, td, te, tf] = it.transform; const along = Math.hypot(ta, tb); const up = Math.hypot(tc, td); if (!(along > 0) || !(up > 0)) continue;
          // From the foot of the line, a little under it, to the top of the letters; on a page that is turned the box round them.
          const at = (/** @type {number} */ s, /** @type {number} */ v) => { const l = s * it.width; const x = te + (ta / along) * l + tc * v; const y = tf + (tb / along) * l + td * v; return [a * x + c * y + e, b * x + d * y + f]; };
          const [s0, s1] = [shareAt(it.str, n0), shareAt(it.str, n1)]; const corners = [at(s0, -0.22), at(s1, -0.22), at(s0, 0.88), at(s1, 0.88)];
          const xs = corners.map((p) => p[0]); const ys = corners.map((p) => p[1]); const [x, y] = [Math.min(...xs), Math.min(...ys)];
          out.push({ hit, x: x / view.width, y: y / view.height, w: (Math.max(...xs) - x) / view.width, h: (Math.max(...ys) - y) / view.height });
        }
        hit++;
      }
      return out;
    }

    return { load, open, extract, paragraphsOf, metadata, remarks, render, find, pdfDate, FONTS, available: () => !!ready };
  });
})();
