// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The drawing under a storey as *Bygg delar* reads it (P-448, P-429), whichever kind of underlay it is: a DXF file as it is, a PDF page
 * as the lines drawn on it (data/pdf-lines), and a picture, or a page that is one, as the lines found in its pixels
 * (data/scan-lines), with its texts when the person asks for them (`texts`). All are in the underlay's own coordinates, so that the placement holds for the lines and the picture alike.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/underlay-drawing', ['data/model', 'data/underlays', 'data/pdf-lines', 'data/scan-lines', 'data/drawing-parts', 'data/drawing-scale', 'data/picture-straight'], (model, underlays, pdfLines, scanLines, parts, drawingScale, straight) => {
    const say = (key, params) => D.t('model.plan.parts.' + key, params);
    /** The dots per inch a page that is a picture is read at. */
    const DPI = 200;
    const NAMED = { '#000000': 'black', '#ff0000': 'red', '#00ff00': 'green', '#0000ff': 'blue', '#ffff00': 'yellow', '#00ffff': 'cyan', '#ff00ff': 'magenta', pattern: 'pattern' };
    /** A colour in words where it has one, grey by its share of black. */
    function colourName(c) {
      const near = NAMED[c]; if (near) return say('color.' + near);
      const v = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)); return Math.max(...v) - Math.min(...v) <= 12 ? (v[0] < 40 ? say('color.black') : say('color.grey', { n: String(Math.round(100 - v[0] / 2.55)) })) : c;
    }
    const names = () => ({ lines: say('layer.lines'), arcs: say('layer.arcs'), fills: say('layer.fills'), colors: Object.fromEntries(D.require('data/scan-colors').NAMES.map((/** @type {string} */ c) => [c, say('color.' + c)])) });

    /** A picture underlay as it came, which has the finest lines; one the browser cannot show, as its preview. `close` lets go of its pixels, which can be hundreds of megabytes. @param {any} item @returns {Promise<{image: any, size: number[], close: () => void}>} */
    async function pictureOf(item) {
      const shown = await underlays.sourceOf(item);
      const got = await underlays.bytesOf(item, 'original').catch(() => null);
      // The preview is the plan's own and stays; the original was decoded for this alone.
      let own = got ? await underlays.bitmapOf(got.bytes, got.type).catch(() => null) : null;
      if (own && item.corners) { const came = own; own = await straight.straighten(came, item.corners); if (came.close) came.close(); }
      return { image: own || shown.image, size: shown.size, close: () => { if (own && own.close) own.close(); else if (own && own.getContext) own.width = 0; } };
    }
    /** A page drawn as it is read, on white paper. @param {any} page @param {number[]} size */
    async function drawn(page, size) {
      const canvas = document.createElement('canvas'); const viewport = page.getViewport({ scale: Math.min(DPI / 72, scanLines.SIDE / Math.max(size[0], size[1])) });
      canvas.width = Math.ceil(viewport.width); canvas.height = Math.ceil(viewport.height); const ctx = /** @type {any} */ (canvas.getContext('2d'));
      ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport }).promise;
      return canvas;
    }
    const pageOf = (doc, item) => doc.getPage(Math.min(Math.max(1, item.page || 1), doc.numPages));
    /** The page's scale; a page that says how large one of its units is (a sheet longer than 5 m) by that. */
    function pageScale(words, size, page) { const x = pdfLines.scaleOf(words, size); if (x.own && page.userUnit > 0 && page.userUnit !== 1) x.own *= page.userUnit; return x; }
    /**
     * The scale of a picture of a whole sheet, out of the scale written on it: 1:50 on an A1 says how much a pixel is, whatever the
     * picture's size. A picture without the shape of a sheet has none; a scale without its paper can be any of them.
     * @param {string[]} words @param {number[]} size pixels
     */
    function sheetScale(words, size) {
      const out = { own: /** @type {number|null} */ (null), said: /** @type {number[]} */ ([]), labels: /** @type {Record<string, string>} */ ({}) }; const [long, less] = [Math.max(size[0], size[1]), Math.min(size[0], size[1])];
      if (Math.abs(long / less - Math.SQRT2) > 0.03 * Math.SQRT2) return out;
      const of = (n, paper) => { const v = Math.round(n * 1189.2 / Math.pow(2, paper / 2) / (long * 25.4 / 96) * 1e4) / 1e4; out.labels[v] = say('scale.sheet', { n: D.require('ui/i18n').formatNumber(n), paper: String(paper) }); out.said.push(v); return v; };
      const { named } = pdfLines.scaleOf(words, [0, 0]); const sure = named.filter((x) => x.paper >= 0).map((x) => of(x.n, x.paper));
      if (sure.length && sure.every((v) => Math.abs(v - sure[0]) <= 0.01 * sure[0])) { out.own = sure[0]; out.said = [sure[0]]; }
      if (!sure.length) for (const n of new Set(named.map((x) => x.n))) for (let paper = 0; paper <= 4; paper++) of(n, paper);
      out.said = Array.from(new Set(out.said)).slice(0, 15);
      return out;
    }
    /**
     * The texts of a scanned drawing and the scale they say, read by `reading` (engines/ocr, which asks for its component): only when the person asks.
     * @param {any} item @param {(picture: Blob) => Promise<any>} reading @param {AbortSignal} [signal]
     * @returns {Promise<{items: any[], scale: {own: number|null, said: number[], labels?: Record<string, string>}}>}
     */
    async function texts(item, reading, signal) {
      const layered = (list) => list.map((x) => Object.assign({ layer: say('layer.texts'), ins: -1, read: true }, x));
      if (item.kind === 'image') { const { image, size, close } = await pictureOf(item); try { const list = await scanLines.texts(image, size, reading, signal); return { items: layered(list), scale: sheetScale(list.map((x) => x.text), size) }; } finally { close(); } }
      const doc = await D.require('engines/pdf').open((await underlays.bytesOf(item, 'original')).bytes);
      try {
        const page = await pageOf(doc, item); const v = page.getViewport({ scale: 1 }); const size = [v.width, v.height];
        const list = await scanLines.texts(await drawn(page, size), size, reading, signal); return { items: layered(list), scale: pageScale(list.map((x) => x.text), size, page) };
      } finally { await doc.destroy(); }
    }

    /**
     * @param {any} item an underlay's item @param {{signal?: AbortSignal, look?: boolean}} [o] look: with a page's pens and type as `look` (data/pdf-lines)
     * @returns {Promise<{source: any, from: 'dxf'|'pdf'|'scan', scale: {own: number|null, said: number[]}}>} `source` for data/drawing-parts `open`; `scale` the
     *   one the page itself says it has
     */
    async function read(item, o = {}) {
      const none = { own: null, said: [] };
      if (item.kind === 'dxf') {
        const file = await model.original(item.dataset);
        if (!file || !file.bytes) throw new Error(D.t('model.err.nofile'));
        return { source: await D.ensure(['dxf'], () => D.require('data/dxf-file').decode(file.bytes)), from: 'dxf', scale: none };
      }
      const stopped = () => !!(o.signal && o.signal.aborted);
      if (item.kind === 'image') {
        const { image, size, close } = await pictureOf(item);
        try { return { source: await scanLines.read(image, size, names(), o.signal), from: 'scan', scale: none }; } finally { close(); }
      }
      const got = await underlays.bytesOf(item, 'original'); const pdf = D.require('engines/pdf');
      const doc = await pdf.open(got.bytes);
      try {
        const page = await pageOf(doc, item); const lib = await pdf.load();
        const config = await doc.getOptionalContentConfig().catch(() => null);
        const drawing = await pdfLines.read(page, config, { ops: lib.OPS, pen: (mm, c) => say('layer.pen', { w: D.require('ui/i18n').formatNumber(mm, { minimumFractionDigits: 2, maximumFractionDigits: 2 }), color: colourName(c) }), fill: (c) => say('layer.fill', { color: colourName(c) }),
          arcs: (layer) => say('layer.arcs.of', { layer }), text: say('layer.texts'), known: (name) => parts.guess(name, false), look: o.look === true, alive: () => !stopped() });
        if (!drawing || stopped()) throw new DOMException('stopped', 'AbortError');
        const scale = pageScale(drawing.words, drawing.size, page);
        if (!drawing.scanned) { if (!drawing.items.length) throw new Error(say('err.pdfempty')); const { look, ...source } = drawing; return Object.assign({ source, from: /** @type {const} */ ('pdf'), scale }, look ? { look } : {}); }
        const lines = await scanLines.read(await drawn(page, drawing.size), drawing.size, names(), o.signal, 72 / 25.4);
        for (const x of drawing.items) if (x.kind === 'text') lines.items.push(Object.assign({}, x, { id: lines.items.length + 1 }));
        return { source: lines, from: 'scan', scale };
      } finally { await doc.destroy(); }
    }
    /** The scale a PDF page says it is drawn in, by its own words alone; null for a page that says none or several, and for a picture. @param {any} item @returns {Promise<number|null>} */
    async function scaleOn(item) {
      if (item.kind !== 'pdf') return null;
      const doc = await D.require('engines/pdf').open((await underlays.bytesOf(item, 'original')).bytes);
      try { const page = await pageOf(doc, item); const v = page.getViewport({ scale: 1 }); return pageScale((await pdfLines.texts(page)).map((/** @type {any} */ x) => x.text), [v.width, v.height], page).own; } finally { await doc.destroy(); }
    }
    /** What a page's or a picture's lines say of its scale (data/drawing-scale), kept for the last few. @type {Map<string, Promise<any>>} */ const known = new Map();
    /** @param {any} item @param {any} [source] its lines, when they are read already @param {AbortSignal} [signal] @returns {Promise<any|null>} null for a DXF, which has its units */
    function factsFor(item, source, signal) {
      if (item.kind === 'dxf') return Promise.resolve(null); D.require('data/datasets').took(item.dataset); const key = underlays.keyOf(item);
      if (!known.has(key)) { const got = (async () => drawingScale.factsOf(source || (await read(item, { signal })).source))(); got.catch(() => { known.delete(key); }); known.set(key, got); while (known.size > 12) known.delete(/** @type {string} */ (known.keys().next().value)); }
      return /** @type {Promise<any>} */ (known.get(key));
    }
    return { read, texts, sheetScale, scaleOn, factsFor, forget: () => known.clear() };
  });
})();
