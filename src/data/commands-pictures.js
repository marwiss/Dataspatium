// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Pictures of what is not a building model, for whom cannot see the app's windows (P-2861): `render_map` draws a plan, a layer, a table
 * with places, a raster or a DXF drawing, whole or a part, with its place (viz/map-picture); `render_page` draws a page of a PDF or a
 * picture of a collection, whole or a part, in the page's own measures, the same as add_underlay takes its points in. The picture goes in
 * the answer after the person's yes (data/picture-answers); the file stays in the app, as the other pictures' do. `read_picture_text` (P-2878)
 * reads the text in them on this computer (data/ocr) and answers the text, never the picture.
 *
 * `chartFacts` says of a saved chart which datasets it is drawn of, and whether a photo or a scan may stand in it: a chart of pictures, a
 * map with a raster or a service's pictures, a specification with a picture in it, and code that reads one.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/commands-pictures', ['data/datasets', 'data/kinds'], (datasets, kinds) => {
    const t = (/** @type {string} */ k, /** @type {any} */ p) => D.t(k, p);
    const MM = 72 / 25.4;
    /** The longest side of a page's picture in pixels, and the finest a part of a PDF is drawn (dots an inch). */
    const LONG = 1800; const DPI = 400;
    /** The most pictures or pages read at a time, and how sure (percent) a reading has to be not to be told of. */
    const READ = 40; const SURE = 70;
    const round = (/** @type {number} */ v, d = 1000) => Math.round(v * d) / d;
    /** Kinds of datasets that hold pictures or pages. */
    const HOLDS = /^(images|document|raster)$/;
    /** Code that reads a picture, in R or Python. */
    const READS = /readPNG|readJPEG|readTIFF|readbitmap|image_read|magick|rasterImage|rasterGrob|annotation_raster|annotation_custom|geom_image|layout_image|imread|imshow|PIL|Image\.open|cv2|rasterio|terra|stars|b64/;

    /** @param {any} chart @returns {Promise<{datasets: any[], photo: boolean}>} */
    async function chartFacts(chart) {
      const layers = ((chart.map && chart.map.layers) || []).filter(Boolean); const ids = Array.from(new Set([chart.datasetId].concat(layers.map((/** @type {any} */ l) => l.datasetId)).filter(Boolean)));
      const list = (await Promise.all(ids.map((id) => datasets.get(id)))).filter(Boolean); const code = D.require('viz/code-charts').isCode(chart.kind);
      const photo = chart.kind === 'pictures' || list.some((ds) => HOLDS.test(ds.kind || '')) || layers.some((/** @type {any} */ l) => /^(raster|wms|tiles)$/.test(l.kind)) || (chart.kind === 'map' && /^(wms|tiles|custom)$/.test((chart.map && chart.map.basemap) || ''))
        || (code && READS.test(JSON.stringify(chart))) || (chart.kind === 'vega' && /"image"|data:image/.test(JSON.stringify(chart.vega || {})));
      return { datasets: list, photo };
    }
    /** A file a command made as a picture for its answer: one alone, a PNG or an SVG. @param {{name: string, blob: Blob}[]} files @returns {Promise<Blob|null>} */
    async function pictureOf(files) {
      if (files.length !== 1) return null;
      const { blob, name } = files[0]; if (/\.png$/i.test(name)) return blob.type === 'image/png' ? blob : new Blob([blob], { type: 'image/png' });
      if (!/\.svg$/i.test(name)) return null;
      const out = D.require('viz/export'); const text = await blob.text(); return out.svgToPng(text, { scale: Math.max(1, Math.min(3, 1600 / out.svgSize(text).width)), background: '#ffffff' });
    }
    /** How many units a pixel is, of the picture that was answered, or of the file. @param {number[]} bounds @param {any} image @param {number} width */
    const perPixel = (bounds, image, width) => round((bounds[2] - bounds[0]) / ((image && image.width) || width), 1e6);

    /** @param {{define: (what: any) => any, dataset: (ref: string) => Promise<any>, keep: (files: any[], made: any) => string[], origin: (ids: string[]) => Promise<any>}} own */
    function add({ define, dataset, keep, origin }) {
      const named = (/** @type {any} */ ds, /** @type {string} */ ext, more = '') => D.require('platform/files').safeName([ds.name, more].filter(Boolean).join(' '), ext);
      define({
        name: 'render_map',
        async run(a, ctx = {}) {
          const ds = await dataset(a.dataset); const background = a.background ? await dataset(a.background) : null;
          const got = await D.ensure(['plan', 'raster'], () => D.require('viz/map-picture').make(ds, { bounds: a.bounds, background, signal: ctx.signal }));
          const shown = await ctx.show(got.blob, { datasets: got.datasets, photo: got.photo });
          const [file] = keep([{ name: named(ds, 'png'), blob: got.blob }], await origin(got.datasets.map((/** @type {any} */ x) => x.id)));
          return Object.assign({ file, bounds: got.bounds, crs: got.crs, unit: got.unit, units_per_pixel: perPixel(got.bounds, shown.image, got.width), note: got.note || null }, shown);
        },
      });

      /** A page of a PDF, or the part asked for. */
      async function pdf(k, item, bounds) {
        const bytes = (await k.bytesOf(item, 'original')).bytes; const whole = bounds ? null : await k.pdfPage(bytes, item.page, { max: LONG, dpi: DPI });
        if (whole) return { canvas: whole.image, size: whole.size.map((/** @type {number} */ v) => v / MM), bounds: null, pages: whole.pages };
        const first = await k.pdfPage(bytes, item.page, { max: 16 }); const size = first.size.map((/** @type {number} */ v) => v / MM); const box = within(bounds, size);
        const part = await k.pdfPage(bytes, item.page, { max: LONG, dpi: DPI, box: box.map((v) => v * MM) }); return { canvas: part.image, size, bounds: box, pages: first.pages };
      }
      /** A picture, or the part asked for, from the original when the browser reads it and it is the same picture. */
      async function image(k, item, bounds) {
        const read = async (/** @type {string} */ which) => { const got = await k.bytesOf(item, which); return createImageBitmap(new Blob([got.bytes], { type: got.type || 'image/png' })); };
        const small = await read('preview'); const large = await read('original').catch(() => null); const size = [small.width, small.height];
        const from = large && large.width >= small.width && Math.abs(large.width / large.height - small.width / small.height) < 0.01 * small.width / small.height ? large : small; const k1 = from.width / size[0];
        const box = bounds ? within(bounds, size) : [0, 0, size[0], size[1]]; const [w, hgt] = [(box[2] - box[0]) * k1, (box[3] - box[1]) * k1]; const s = Math.min(1, LONG / Math.max(w, hgt));
        const canvas = document.createElement('canvas'); canvas.width = Math.max(1, Math.round(w * s)); canvas.height = Math.max(1, Math.round(hgt * s));
        /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d')).drawImage(from, box[0] * k1, (size[1] - box[3]) * k1, w, hgt, 0, 0, canvas.width, canvas.height);
        small.close(); if (large) large.close();
        return { canvas, size, bounds: bounds ? box : null, pages: 1 };
      }
      /** The part asked for, within the page. @param {number[]} b @param {number[]} size */
      function within(b, size) {
        const box = Array.isArray(b) && b.length === 4 && b.every(Number.isFinite) ? [Math.max(0, b[0]), Math.max(0, b[1]), Math.min(size[0], b[2]), Math.min(size[1], b[3])] : null;
        if (!box || !(box[2] > box[0]) || !(box[3] > box[1])) throw new Error(t('pictures.err.part', { width: round(size[0], 10), height: round(size[1], 10) }));
        return box;
      }
      define({
        name: 'render_page',
        async run(a, ctx = {}) {
          const ds = await dataset(a.dataset); const k = await D.ensure(['bearbeta'], () => D.require('data/underlays'));
          const kind = kinds.of(ds) === kinds.PROFILES.images ? 'image' : (k.candidates([ds])[0] || {}).kind; if (kind !== 'image' && kind !== 'pdf') throw new Error(t('pictures.err.page.kind', { name: ds.name }));
          const files = await k.filesOf(ds, kind); const file = a.file ? files.find((/** @type {any} */ f) => f.name === a.file) : files[0];
          if (!file) throw new Error(t('commands.underlay.err.file', { name: String(a.file || ''), list: files.map((/** @type {any} */ f) => f.name).slice(0, 20).join(', ') }));
          const page = a.page || 1; const item = { dataset: ds.id, kind, file: file.name, page };
          const got = await (kind === 'pdf' ? pdf : image)(k, item, a.bounds); if (page > got.pages) throw new Error(t('commands.underlay.err.page', { n: page, of: got.pages }));
          if (ctx.signal && ctx.signal.aborted) throw new Error(t('commands.err.cancelled'));
          const blob = await new Promise((resolve, reject) => { got.canvas.toBlob((/** @type {Blob|null} */ b) => (b ? resolve(b) : reject(new Error(t('viz.err.png')))), kind === 'pdf' ? 'image/png' : 'image/jpeg', 0.9); });
          const shown = await ctx.show(blob, { datasets: [ds], photo: true, more: file.name + (got.pages > 1 ? ' · ' + t('pictures.page', { n: page }) : '') });
          const bounds = (got.bounds || [0, 0, got.size[0], got.size[1]]).map((/** @type {number} */ v) => round(v));
          const [out] = keep([{ name: named(ds, kind === 'pdf' ? 'png' : 'jpg', got.pages > 1 ? String(page) : ''), blob }], await origin([ds.id]));
          return Object.assign({ file: out, shows: file.name, page, pages: got.pages, size: got.size.map((/** @type {number} */ v) => round(v)), bounds, unit: kind === 'pdf' ? 'mm' : 'px', units_per_pixel: perPixel(bounds, shown.image, got.canvas.width) }, shown);
        },
      });
      // Text in pictures and scanned pages (P-2878), read on this computer; the reading's own parts are fetched with consent the first time.
      define({
        name: 'read_picture_text',
        async run(/** @type {any} */ a, /** @type {any} */ ctx = {}) {
          const ds = await dataset(a.dataset); const profile = kinds.of(ds); const pictures = profile === kinds.PROFILES.images; if (!pictures && profile !== kinds.PROFILES.document) throw new Error(t('pictures.err.page.kind', { name: ds.name }));
          const ocr = await D.ensure(['ocr', 'import', 'recipes'], () => D.require('data/ocr')); const notes = /** @type {string[]} */ ([]);
          const all = pictures ? (await D.require('data/dataset-files').list(ds.id, 'preview')).map((/** @type {any} */ f) => ({ name: f.name })) : ((await datasets.ensureOpen(ds.id)).meta.documents || []).filter(ocr.isPdf);
          const lost = (a.files || []).find((/** @type {string} */ n) => !all.some((/** @type {any} */ f) => f.name === n)); if (lost || !all.length) throw new Error(lost ? t('commands.underlay.err.file', { name: lost, list: all.map((/** @type {any} */ f) => f.name).slice(0, 20).join(', ') }) : t('pictures.err.page.kind', { name: ds.name }));
          const from = a.files && a.files.length ? all.filter((/** @type {any} */ f) => a.files.includes(f.name)) : all; const language = a.language || D.require('ui/i18n').language();
          const signal = { stop: false }; const stop = () => { signal.stop = true; }; if (ctx.signal) { if (ctx.signal.aborted) stop(); else ctx.signal.addEventListener('abort', stop, { once: true }); }
          const options = Object.assign({ language, signal }, ctx.unattended ? { ask: false } : {}); let into = ds.id; let left = 0; const files = /** @type {any[]} */ ([]); const read = /** @type {Array<{file: string, pages: number[]}>} */ ([]);
          try {
            if (pictures) {
              const made = await ocr.picturesToDocuments(ds.id, from.slice(0, READ).map((/** @type {any} */ f) => f.name), Object.assign({ name: t('ocr.collection.name', { name: ds.name }) }, options)); if (!made) throw new Error(t('commands.err.cancelled'));
              into = made.id; for (const d of (await datasets.ensureOpen(into)).meta.documents) { files.push({ file: d.name, pages: 1, words: d.words, confidence: Math.round(d.ocr.confidence) }); read.push({ file: d.name, pages: [1] }); } left = from.length - files.length;
            } else for (const d of from) {
              const pages = await ocr.pagesWithoutText(ds.id, d); const room = READ - files.reduce((n, f) => n + f.pages, 0); const got = room > 0 && !signal.stop ? await ocr.readDocument(ds.id, d, Object.assign({ most: room }, options)) : { pages: 0, words: 0, confidence: 0 };
              left += pages.length - got.pages; if (got.pages) { files.push({ file: d.name, pages: got.pages, words: got.words, confidence: got.confidence }); read.push({ file: d.name, pages: pages.slice(0, got.pages) }); }
            }
          } finally { if (ctx.signal) ctx.signal.removeEventListener('abort', stop); D.require('engines/ocr').terminate(); }
          let text = ''; const { engine } = await datasets.ensureOpen(into);
          for (const r of read) for (const page of r.pages) {
            const rows = await engine.exec('select text from data where dokument = ? and sida = ? order by stycke', [r.file, page]); const said = (rows[0] ? rows[0].values : []).map((/** @type {any[]} */ v) => String(v[0])).join('\n');
            text += (text ? '\n\n' : '') + `[${r.file}${pictures ? '' : ' · ' + page}]\n` + said;
          }
          const most = a.limit || 4000; if (left) notes.push(t('commands.read.left', { n: left })); if (!files.length && !left) notes.push(t('commands.read.nothing')); for (const f of files) if (f.confidence < SURE) notes.push(t('commands.read.unsure', { name: f.file, n: f.confidence }));
          return { dataset: into, language, files, text: text.slice(0, most), truncated: text.length > most, left, uncertain: notes };
        },
      });
    }
    return { add, chartFacts, pictureOf };
  });
})();
