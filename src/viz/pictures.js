// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A picture collection as a chart (kind `pictures`): the thumbnails of an image collection (data/kinds `images`) in a grid,
 * newest or oldest first, with a caption from a column, for a dashboard or a published page. Live it shows the dataset's own
 * thumbnails (object URLs, data/dataset-files); exported as SVG, PNG or HTML the thumbnails are embedded as data URLs, so the
 * file stands alone. The dashboard's shared filters apply to its rows like to any chart's. Nothing is fetched; every caption is
 * escaped.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/pictures', ['data/datasets', 'data/dataset-files', 'viz/export', 'viz/theme', 'platform/text'], (datasets, dsFiles, vizExport, theme, text) => {
    const esc = text.escapeHtml;
    /** The definition a new chart starts with. */
    const defaults = () => ({ limit: 12, columns: 4, caption: 'fil', order: 'newest' });
    const clamp = (v, lo, hi, fallback) => { const n = Math.trunc(Number(v)); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : fallback; };

    /**
     * The pictures to show: [{name, caption}] from the dataset's rows (its `fil` column), filtered like the other charts.
     * @param {any} chart @param {{extraFilters?: Array<{field: string, op: string, value: any}>}} [options]
     */
    async function rowsOf(chart, options = {}) {
      const def = Object.assign(defaults(), chart.pictures || {});
      const handle = await datasets.ensureOpen(chart.datasetId);
      const has = (c) => handle.columns.some((x) => x.name === c);
      if (!has('fil')) throw new Error(D.t('pictures.err.nofiles'));
      const q = datasets.quoteIdent;
      const caption = def.caption && has(def.caption) ? def.caption : 'fil';
      const where = []; const params = [];
      for (const f of options.extraFilters || []) if (has(f.field)) { where.push(`${q(f.field)} = ?`); params.push(f.value); }
      const order = has('datum') ? `${q('datum')} ${def.order === 'oldest' ? 'asc' : 'desc'}, rowid` : 'rowid';
      const r = await handle.engine.exec(`select ${q('fil')}, ${q(caption)} from data where ${q('fil')} is not null${where.length ? ' and ' + where.join(' and ') : ''} order by ${order} limit ${clamp(def.limit, 1, 200, 12)}`, params);
      return { def: Object.assign(def, { columns: clamp(def.columns, 1, 8, 4) }), rows: (r[0] ? r[0].values : []).map((row) => ({ name: String(row[0]), caption: row[1] === null || row[1] === undefined ? '' : String(row[1]) })) };
    }
    /** A thumbnail as a data URL (for files that stand alone), or null. */
    async function dataUrl(id, name) {
      const file = await dsFiles.read(id, name, 'thumb') || await dsFiles.read(id, name, 'preview');
      if (!file) return null;
      let bin = '';
      for (let i = 0; i < file.bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, Array.from(file.bytes.subarray(i, i + 0x8000)));
      return `data:${/^image\/(jpeg|png|webp|gif)$/.test(file.type) ? file.type : 'image/jpeg'};base64,${btoa(bin)}`;
    }

    /**
     * The grid in a container: a figure per picture with its caption; a click names the picture (`onSelect`).
     * @param {HTMLElement} container @param {any} chart @param {{extraFilters?: any[], onSelect?: (sel: any) => void}} [options]
     */
    async function render(container, chart, options = {}) {
      const { def, rows } = await rowsOf(chart, options);
      const grid = document.createElement('div');
      grid.className = 'dm-pictures';
      grid.style.setProperty('--dm-pictures-columns', String(def.columns));
      for (const row of rows) {
        const fig = document.createElement('figure');
        fig.className = 'dm-pictures-item';
        fig.setAttribute('data-picture', row.name);
        const img = document.createElement('img');
        img.alt = row.caption || row.name; img.loading = 'lazy';
        const url = await dsFiles.url(chart.datasetId, row.name, 'thumb') || await dsFiles.url(chart.datasetId, row.name, 'preview');
        if (url) img.src = url;
        const cap = document.createElement('figcaption');
        cap.textContent = row.caption;
        fig.append(img, cap);
        if (options.onSelect) fig.addEventListener('click', () => options.onSelect({ kind: 'picture', name: row.name }));
        grid.appendChild(fig);
      }
      if (!rows.length) { const p = document.createElement('p'); p.className = 'dm-help'; p.textContent = D.t('pictures.empty'); grid.appendChild(p); }
      container.replaceChildren(grid);
      return { kind: 'pictures', info: { rows: rows.length, total: rows.length }, svg: () => svgFor(chart, options), png: async (scale = 2) => vizExport.svgToPng(await svgFor(chart, options), { scale }), finalize: () => {} };
    }

    /** The grid as an SVG with the thumbnails embedded. @param {any} chart @param {{width?: number, extraFilters?: any[]}} [options] */
    async function svgFor(chart, options = {}) {
      const { def, rows } = await rowsOf(chart, options);
      const tk = theme.tokens();
      const width = options.width || 800;
      const gap = 8; const cols = def.columns;
      const cell = (width - gap * (cols + 1)) / cols; const capH = 18;
      const lines = Math.max(1, Math.ceil(rows.length / cols));
      const height = gap + lines * (cell + capH + gap);
      const parts = [];
      for (let i = 0; i < rows.length; i++) {
        const x = gap + (i % cols) * (cell + gap); const y = gap + Math.floor(i / cols) * (cell + capH + gap);
        const src = await dataUrl(chart.datasetId, rows[i].name);
        if (src) parts.push(`<image href="${esc(src)}" x="${x}" y="${y}" width="${cell}" height="${cell}" preserveAspectRatio="xMidYMid slice"/>`);
        else parts.push(`<rect x="${x}" y="${y}" width="${cell}" height="${cell}" fill="${esc(tk.border)}"/>`);
        parts.push(`<text x="${x + cell / 2}" y="${y + cell + 13}" text-anchor="middle" font-size="11" font-family="${esc(tk.font)}" fill="${esc(tk.text)}">${esc(rows[i].caption.slice(0, 40))}</text>`);
      }
      return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect width="100%" height="100%" fill="${esc(tk.background)}"/>${parts.join('')}</svg>`;
    }
    /** @param {any} chart @param {string} format @param {{width?: number, scale?: number, extraFilters?: any[]}} [options] */
    async function toBlob(chart, format, options = {}) {
      const svg = await svgFor(chart, options);
      if (format === 'png') return vizExport.svgToPng(svg, { scale: options.scale || 2 });
      if (format === 'pdf') return vizExport.svgToPdf(svg, { title: chart.name });
      return new Blob([svg], { type: 'image/svg+xml' });
    }
    /** The grid for a published page: figures with the thumbnails embedded, styled by the page. @param {string} id @param {any} chart */
    async function htmlFor(id, chart, options = {}) {
      const { def, rows } = await rowsOf(chart, options);
      const figures = [];
      for (const row of rows) {
        const src = await dataUrl(chart.datasetId, row.name);
        figures.push(`<figure style="margin:0">${src ? `<img src="${esc(src)}" alt="${esc(row.caption || row.name)}" style="width:100%;aspect-ratio:1/1;object-fit:cover">` : ''}<figcaption>${esc(row.caption)}</figcaption></figure>`);
      }
      return `<div id="${esc(id)}" class="dm-pictures-html" style="display:grid;grid-template-columns:repeat(${def.columns},minmax(0,1fr));gap:8px">${figures.join('')}</div>`;
    }
    return { defaults, rowsOf, render, svgFor, toBlob, htmlFor };
  });
})();
