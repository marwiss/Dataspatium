// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Chart export helpers: SVG text to Blob, PNG (via canvas, with the Inter font embedded so text
 * renders the same as on screen) and PDF (jsPDF + svg2pdf.js, loaded on demand; PDF/A through viz/pdfa).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/export', ['viz/svg-clean'], (svgClean) => {
    let fontCssPromise = null;
    const toB64 = D.require('platform/text').base64Of;

    /** @font-face rules with the embedded Inter files as data URLs (cached). */
    function fontCss() {
      if (!fontCssPromise) {
        fontCssPromise = (async () => {
          const rules = [];
          for (const [weight, name] of [[400, 'fonts/inter-latin-400-normal.woff2'], [500, 'fonts/inter-latin-500-normal.woff2'], [600, 'fonts/inter-latin-600-normal.woff2']]) {
            try { const buf = await D.assets.load(name); rules.push(`@font-face{font-family:"Inter";font-style:normal;font-weight:${weight};src:url(data:font/woff2;base64,${toB64(buf)}) format("woff2");}`); } catch (_e) { /* font optional */ }
          }
          return rules.join('');
        })();
      }
      return fontCssPromise;
    }

    /** Size of an SVG from its attributes or viewBox. */
    function svgSize(svgText) {
      const w = /<svg[^>]*\swidth="([\d.]+)(px)?"/.exec(svgText); const h = /<svg[^>]*\sheight="([\d.]+)(px)?"/.exec(svgText);
      if (w && h) return { width: Number(w[1]), height: Number(h[1]) };
      const vb = /<svg[^>]*\sviewBox="([\d.\s-]+)"/.exec(svgText);
      if (vb) { const p = vb[1].trim().split(/\s+/).map(Number); return { width: p[2], height: p[3] }; }
      return { width: 640, height: 400 };
    }

    /** SVG with the Inter font embedded in a <style> element (for PNG rendering and sharing). */
    async function svgWithFonts(svgText) {
      if (!/Inter/.test(svgText)) return svgText;
      const css = await fontCss();
      if (!css) return svgText;
      return svgText.replace(/<svg([^>]*)>/, (m, attrs) => `<svg${attrs}><style>${css}</style>`);
    }

    function svgBlob(svgText) { return new Blob([svgText.startsWith('<?xml') ? svgText : '<?xml version="1.0" encoding="UTF-8"?>\n' + svgText], { type: 'image/svg+xml;charset=utf-8' }); }

    /** Rasterise SVG text to a PNG blob. */
    async function svgToPng(svgText, options = {}) {
      const { width, height } = svgSize(svgText);
      const scale = options.scale || 2;
      const text = await svgWithFonts(svgText);
      const url = URL.createObjectURL(new Blob([text], { type: 'image/svg+xml;charset=utf-8' }));
      try {
        const img = await new Promise((resolve, reject) => { const i = new Image(); i.onload = () => resolve(i); i.onerror = () => reject(new Error(D.t('viz.err.svg.image'))); i.src = url; });
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(width * scale); canvas.height = Math.round(height * scale);
        const ctx = canvas.getContext('2d');
        if (options.background) { ctx.fillStyle = options.background; ctx.fillRect(0, 0, canvas.width, canvas.height); }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        return await new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error(D.t('viz.err.png')))), 'image/png'));
      } finally { URL.revokeObjectURL(url); }
    }

    /** A credit in rows of words that fit a width of so many pixels at 10 px, the size it is written in (P-2474, P-2487). @param {string} words @param {number} width */
    function creditLines(words, width) {
      const lines = /** @type {string[]} */ ([]); const most = Math.max(20, Math.floor((width - 24) / 5.6));
      for (const word of words.split(' ')) {
        const last = lines.length - 1;
        if (last >= 0 && (lines[last] + ' ' + word).length <= most) lines[last] += ' ' + word; else if (word) lines.push(word);
      }
      return lines;
    }
    const CREDIT_ROW = 13; const CREDIT_ROOM = 8;
    /**
     * A drawing with a strip of its own below it that says whom to credit (P-2487): nothing of the drawing is covered.
     * @param {string} svgText @param {string} words @param {{font: string, text: string, background: string}} look viz/theme's tokens
     */
    function creditSvg(svgText, words, look) {
      const doc = new DOMParser().parseFromString(svgText, 'image/svg+xml'); const root = doc.documentElement;
      if (root.localName !== 'svg' || doc.querySelector('parsererror')) throw new Error(D.t('viz.err.svg.image'));
      const sized = (/** @type {string} */ name) => /^([\d.]+)(px|pt)?$/.exec((root.getAttribute(name) || '').trim()); const [w, h] = [sized('width'), sized('height')];
      const vb = (root.getAttribute('viewBox') || '').trim().split(/[\s,]+/).map(Number); const box = vb.length === 4 && vb.every(Number.isFinite) ? vb : [0, 0, w ? Number(w[1]) : 640, h ? Number(h[1]) : 400];
      // The drawing's own units to a pixel: R and matplotlib write points.
      const k = w ? box[2] / (Number(w[1]) * (w[2] === 'pt' ? 4 / 3 : 1)) : 1; const lines = creditLines(words, box[2] / k); const strip = (lines.length * CREDIT_ROW + CREDIT_ROOM) * k; const top = box[1] + box[3];
      if (h) root.setAttribute('height', `${num(Number(h[1]) * (1 + strip / box[3]))}${h[2] || ''}`);
      root.setAttribute('viewBox', [box[0], box[1], box[2], num(box[3] + strip)].join(' '));
      const el = (/** @type {string} */ name, /** @type {Record<string, any>} */ attrs, /** @type {string} */ text = '') => { const x = doc.createElementNS('http://www.w3.org/2000/svg', name); for (const [a, v] of Object.entries(attrs)) x.setAttribute(a, String(v)); x.textContent = text; return x; };
      const g = el('g', { 'data-credit': '', 'font-family': look.font, 'font-size': num(10 * k), fill: look.text });
      g.append(el('rect', { x: box[0], y: num(top), width: box[2], height: num(strip), fill: look.background }), ...lines.map((l, i) => el('text', { x: num(box[0] + box[2] - 8 * k), y: num(top + (i * CREDIT_ROW + 11) * k), 'text-anchor': 'end' }, l)));
      root.append(g); return new XMLSerializer().serializeToString(root);
    }
    const num = (/** @type {number} */ v) => Math.round(v * 1000) / 1000;
    /** creditSvg for a picture. @param {Blob} blob @param {string} words @param {{font: string, text: string, background: string}} look @param {number} k the picture's pixels to one of the drawing's */
    async function creditPng(blob, words, look, k) {
      const img = await createImageBitmap(blob); const lines = creditLines(words, img.width / k); const strip = Math.round((lines.length * CREDIT_ROW + CREDIT_ROOM) * k);
      const canvas = document.createElement('canvas'); canvas.width = img.width; canvas.height = img.height + strip; const ctx = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'));
      ctx.drawImage(img, 0, 0); img.close(); ctx.fillStyle = look.background; ctx.fillRect(0, canvas.height - strip, canvas.width, strip);
      ctx.fillStyle = look.text; ctx.font = `${10 * k}px ${look.font}`; ctx.textAlign = 'right'; lines.forEach((l, i) => ctx.fillText(l, canvas.width - 8 * k, canvas.height - strip + (i * CREDIT_ROW + 11) * k));
      return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error(D.t('viz.err.png')))), 'image/png'));
    }

    let pdfLibs = null;
    async function ensurePdfLibs() {
      if (!pdfLibs) {
        pdfLibs = (async () => {
          if (!globalThis.jspdf) await D.assets.loadVendorScript('vendor/jspdf/jspdf.umd.min.js');
          if (!globalThis.svg2pdf) await D.assets.loadVendorScript('vendor/svg2pdf.js/svg2pdf.umd.min.js');
          return globalThis.jspdf.jsPDF;
        })();
      }
      return pdfLibs;
    }

    /** SVG text as an element to draw a PDF from, without what could run or fetch in the page (viz/svg-clean). @param {string} svgText */
    function drawable(svgText) {
      const el = svgClean.clean(svgText);
      if (!el) throw new Error(D.t('viz.err.svg.pdf'));
      return document.importNode(el, true);
    }

    /** drawable, made in turns: a sheet of drawings has thousands of elements. @param {string} svgText @param {any} pace platform/turns.pace() @returns {Promise<Element>} */
    async function drawableIn(svgText, pace) {
      const el = await svgClean.cleanIn(svgText, pace);
      if (!el) throw new Error(D.t('viz.err.svg.pdf'));
      return document.importNode(el, true);
    }

    /** Vector PDF from SVG text (one page sized to the chart, in points). */
    async function svgToPdf(svgText, options = {}) {
      await Promise.all([ensurePdfLibs(), D.loadGroup('pdf')]);
      const pdfa = D.require('viz/pdfa');
      const { width, height } = svgSize(svgText);
      const doc = await pdfa.create({ orientation: width >= height ? 'landscape' : 'portrait', unit: 'pt', format: [width, height] }, { mono: pdfa.isMono(svgText) });
      const el = drawable(svgText);
      // R writes how wide each text is in its own typeface. The PDF has another, whose letters it spread out, and a text of one letter got an
      // endless space after it, where readers stopped: the rest of the texts were gone (P-2536).
      for (const x of el.querySelectorAll('[textLength]')) { x.removeAttribute('textLength'); x.removeAttribute('lengthAdjust'); }
      // svg2pdf needs the element in a document to resolve computed styles.
      const holder = document.createElement('div');
      holder.style.cssText = 'position:absolute; left:-20000px; top:0;';
      holder.appendChild(el);
      document.body.appendChild(holder);
      // One picture to a reader who does not see it, named by its title when the caller has no better words.
      const alt = options.alt || (options.title ? D.t('viz.pdf.alt', { name: options.title }) : '');
      const tags = alt ? D.require('viz/pdf-tags').create(doc) : null;
      const put = () => doc.svg(holder.firstElementChild, { x: 0, y: 0, width, height });
      try { if (tags) await tags.figure(alt, width, height, put); else await put(); } finally { holder.remove(); }
      return pdfa.finish(doc, { title: options.title, tags });
    }

    const MIME = { svg: 'image/svg+xml', png: 'image/png', pdf: 'application/pdf' };
    return { creditLines, creditSvg, creditPng, svgBlob, svgToPng, svgToPdf, drawable, drawableIn, svgWithFonts, svgSize, fontCss, ensurePdfLibs, MIME };
  });
})();
