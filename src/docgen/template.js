// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Document templates: Markdown text with Mustache placeholders plus three Dataspatium tags that are
 * resolved before Mustache runs:
 *   {{#tabell}}kolumner: a, b; sortera: b fallande; topp: 20; filter: lan = Skåne län; rubrik: …{{/tabell}}
 *   {{diagram "Namn på sparat diagram" | bredd: 600 | hojd: 320}}
 *   {{karta "Datamängd"}}, {{graf "Datamängd"}}, {{modell "Datamängd"}} and {{plan "Datamängd"}}
 *   {{sidbrytning}}
 * Mustache's HTML escaping is turned off here; every output builder escapes for its own format. A value of a dataset is written as
 * literal text for the Markdown (`_raw` in the context), so data never becomes a heading, a link or a table; {{{value}}} gives it as it is.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('docgen/template', ['viz/data', 'viz/charts', 'viz/render', 'data/datasets', 'data/profile', 'ui/i18n', 'data/credit', 'platform/text'], (vizData, charts, render, datasets, profileMod, i18n, credit, textTools) => {
    const TOKEN = '\u0000';
    /** A line break inside a row's value until the template is filled in: in a table written with pipes it would end the row. */
    const BREAK = '\u0001';
    const cellOf = (/** @type {any} */ s) => String(s).replace(/\u0001/g, '').replace(/\r\n?|\n/g, BREAK);
    const RE_TABLE = /\{\{#tabell\}\}([\s\S]*?)\{\{\/tabell\}\}/g;
    /** {{diagram}} alone: the saved charts of the dataset itself, but those written as code, which start an engine of their own. */
    const RE_OWN_CHARTS = /\{\{diagram\}\}/g;
    const RE_CHART = /\{\{diagram\s+"([^"]+)"([^}]*)\}\}/g;
    /** {{bild "fil.jpg" | bredd: 400}}: a picture from an image dataset (the context dataset first, then any other). */
    const RE_IMAGE = /\{\{bild\s+"([^"]+)"([^}]*)\}\}/g;
    /** {{karta "datamängd" | bredd: 600}} and the same for graf, modell and plan: a dataset's own picture, without a saved chart. */
    const RE_OWN = /\{\{(karta|graf|modell|plan)\s+"([^"]+)"([^}]*)\}\}/g;
    const OWN_KIND = { karta: 'map', plan: 'map', graf: 'graph', modell: 'model' };
    const RE_PAGEBREAK = /\{\{sidbrytning\}\}/g;
    const t = i18n.t;

    async function ensureMustache() {
      if (!globalThis.Mustache) await D.assets.loadVendorScript('vendor/mustache/mustache.min.js');
      const M = globalThis.Mustache;
      M.escape = (s) => String(s);
      return M;
    }

    // NUL marks the block tokens, so a value never carries one.
    const fmt = (v) => (v === null || v === undefined ? '' : (typeof v === 'number' ? i18n.formatNumber(v) : String(v).replace(/\u0000/g, '')));
    /** Whether a column holds years, by its name (ar, byggår, year): 2024 is then written without a space. @param {any} c */
    const isYear = (c) => (c.type === 'integer' || c.type === 'number') && [c.name, c.label].some((x) => /(^|[^a-zåäö])(ar|aar|år|year|vuosi|ár)$|årtal|artal|(bygg|bygd|start|slut|bas|mät|födelse|skol|kalender|budget|inkomst|val|installations|tillverknings|renoverings|planerat)[ _]?(år|ar)$|^year|jahr$/i.test(String(x || '').trim()));
    /** A value of a column: a year as it is written, yes and no as words, other numbers with the language's separators. @param {any} v @param {any} c */
    const fmtOf = (v, c) => (c && c.type === 'boolean' && /^(0|1|true|false)$/i.test(String(v)) ? t(/^(1|true)$/i.test(String(v)) ? 'common.yes' : 'common.no') : typeof v === 'number' && c && Number.isInteger(v) && v >= 1000 && v <= 2999 && isYear(c) ? String(v) : fmt(v));
    const asText = textTools.markdownText;
    /** A context whose values are not literal yet, with every text made so; what the app keeps for itself (`_…`) is left. @param {any} ctx @returns {any} */
    function literalContext(ctx) {
      const deep = (/** @type {any} */ v) => (typeof v === 'string' ? asText(v) : Array.isArray(v) ? v.map(deep) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, deep(x)])) : v);
      return ctx._raw ? Object.assign(Object.fromEntries(Object.entries(ctx).map(([k, v]) => [k, k.startsWith('_') ? v : deep(v)])), { _raw: false }) : ctx;
    }
    const pad = (n) => String(n).padStart(2, '0');
    const key = (s) => String(s).trim().toLowerCase().replace(/å/g, 'a').replace(/ä/g, 'a').replace(/ö/g, 'o');
    const valueLabelsText = datasets.valueLabelsText;

    /** Parse the body of a {{#tabell}} tag. */
    function parseTableSpec(text) {
      const spec = { kolumner: [], sortera: null, topp: 50, filter: [], rubrik: '', kalla: 'rader', unread: [] };
      for (const part of String(text).split(/;|\n/)) {
        const m = part.match(/^\s*([^:]+?)\s*:\s*([\s\S]*?)\s*$/);
        if (!m) continue;
        const k = key(m[1]); const v = m[2].trim();
        if (k === 'kolumner') spec.kolumner = v.split(',').map((s) => s.trim()).filter(Boolean);
        else if (k === 'sortera') { const sm = v.match(/^(.*?)(?:\s+(fallande|stigande))?$/i); spec.sortera = { col: sm[1].trim(), dir: sm[2] && /fallande/i.test(sm[2]) ? 'desc' : 'asc' }; }
        else if (k === 'topp') spec.topp = Math.max(1, Math.min(5000, Number(v) || 50));
        // Conditions are joined with "och" (Swedish, the template language) or "and"; "innehåller"/"contains" test substrings.
        else if (k === 'filter') for (const cond of v.split(/(\s+(?:och|and|und)\s+)/i)) {
          const fm = cond.match(/^\s*(.+?)\s*(!=|>=|<=|=|>|<|(?<=\s)(?:innehåller|innehaller|contains|enthält)(?=\s|$))\s*(.*)$/i); const last = spec.filter[spec.filter.length - 1];
          // "namn = Bygg och miljö": what is no condition goes on with the value before it. One that is none at all is told of.
          if (!fm) { if (last) last.value += cond; else if (cond.trim()) spec.unread.push(cond.trim()); } else spec.filter.push({ field: fm[1], op: /inneh|contains|enthält/i.test(fm[2]) ? 'contains' : fm[2], value: fm[3] });
        }
        else if (k === 'rubrik') spec.rubrik = v;
        else if (k === 'kalla') spec.kalla = key(v) === 'kolumner' ? 'kolumner' : 'rader';
      }
      for (const f of spec.filter) f.value = f.value.trim().replace(/\s+(?:och|and|und)$/i, '');
      return spec;
    }
    function parseChartOptions(rest) {
      const opts = {};
      for (const part of String(rest || '').split('|')) { const m = part.match(/^\s*([^:]+?)\s*:\s*(\d+)\s*$/); if (m) opts[key(m[1])] = Number(m[2]); }
      return { bredd: opts.bredd || 0, hojd: opts.hojd || 0 };
    }

    /**
     * Template context for a dataset, optionally filtered to one group.
     * @param {string} datasetId @param {{group?: {column: string, value: any}, filters?: any[], maxRows?: number}} [options]
     */
    async function buildContext(datasetId, options = {}) {
      const meta = await datasets.get(datasetId);
      if (!meta) throw new Error(D.t('err.dataset.gone'));
      const columns = await datasets.columns(datasetId);
      const filters = (options.filters || []).concat(options.group ? [{ field: options.group.column, op: '=', value: options.group.value }] : []);
      const data = await vizData.fetchRows(datasetId, { filters, limit: options.maxRows || 1000 });
      const numeric = columns.filter((c) => c.type === 'integer' || c.type === 'number');
      const stats = { summor: {}, medel: {}, minsta: {}, storsta: {} };
      if (numeric.length && data.total) {
        const agg = await vizData.fetchRows(datasetId, { filters, groupBy: [], limit: 1, aggregates: numeric.flatMap((c) => [{ field: c.name, fn: 'sum', as: 's_' + c.name }, { field: c.name, fn: 'mean', as: 'a_' + c.name }, { field: c.name, fn: 'min', as: 'n_' + c.name }, { field: c.name, fn: 'max', as: 'x_' + c.name }]) });
        const r = agg.rows[0] || {};
        for (const c of numeric) { stats.summor[c.name] = fmt(r['s_' + c.name]); stats.medel[c.name] = fmt(r['a_' + c.name] === null || r['a_' + c.name] === undefined ? null : Math.round(r['a_' + c.name] * 100) / 100); stats.minsta[c.name] = fmtOf(r['n_' + c.name], c); stats.storsta[c.name] = fmtOf(r['x_' + c.name], c); }
      }
      const byName = new Map(columns.map((c) => [c.name, c]));
      const rader = data.rows.map((row) => { const o = {}; for (const [k, v] of Object.entries(row)) o[k] = cellOf(fmtOf(v, byName.get(k))); return o; });
      const now = new Date();
      const src = meta.source || {};
      return {
        datamangd: meta.name, beskrivning: meta.description || '',
        antal_rader: fmt(data.total), antal_rader_visade: fmt(data.rows.length), antal_kolumner: String(columns.length),
        kolumner: columns.map((c) => ({ namn: c.name, typ: t('type.' + c.type), etikett: c.label || c.name, beskrivning: c.description || '', enhet: c.unit || '', vardeetiketter: valueLabelsText(c.valueLabels) })),
        rader, forsta: rader[0] || {}, summor: stats.summor, medel: stats.medel, minsta: stats.minsta, storsta: stats.storsta,
        grupp: options.group ? vizData.labelOf(options.group.value, (byName.get(options.group.column) || {}).type) : '', gruppkolumn: options.group ? options.group.column : '',
        datum: `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`, tid: `${pad(now.getHours())}:${pad(now.getMinutes())}`,
        app: 'Dataspatium ' + D.version, kalla: src.publisher || src.connectorName || src.fileName || '', kreditering: credit.line(meta),
        _raw: true, _meta: meta, _columns: columns, _filters: filters, _datasetId: datasetId, _total: data.total, _rows: data.rows,
      };
    }

    /** Context with a per-column profile for codebooks. */
    async function codebookContext(datasetId, options = {}) {
      const ctx = await buildContext(datasetId, Object.assign({ maxRows: 50 }, options));
      const prof = await profileMod.profile(datasetId);
      ctx.dubbletter = fmt(prof.duplicates);
      ctx.kolumner = prof.columns.map((c) => ({
        namn: c.name, typ: t('type.' + c.type), etikett: c.label || c.name, beskrivning: c.description || '', enhet: c.unit || '', vardeetiketter: valueLabelsText(c.valueLabels), saknade: fmt(c.nulls), unika: fmt(c.distinct), minsta: fmt(c.min), storsta: fmt(c.max),
        medel: c.mean === null || c.mean === undefined ? '' : fmt(Math.round(c.mean * 100) / 100), ar_unik: !!c.unique,
        anmarkningar: c.warnings.map((w) => t('profile.warn.' + w.kind, { n: fmt(w.count) })).join('; '),
      }));
      return ctx;
    }

    async function resolveTable(spec, ctx) {
      if (spec.kalla === 'kolumner') {
        const cols = ['namn', 'typ', 'etikett', 'beskrivning', 'enhet'].concat(ctx.kolumner.some((k) => k.vardeetiketter) ? ['vardeetiketter'] : []);
        const heads = { namn: 'common.name', typ: 'common.type', etikett: 'param.label', beskrivning: 'common.description', enhet: 'column.unit', vardeetiketter: 'column.valuelabels' };
        return { caption: spec.rubrik, columns: cols.map((c) => D.t(heads[/** @type {keyof typeof heads} */ (c)])), rows: ctx.kolumner.map((k) => cols.map((c) => k[c] || '')), numeric: cols.map(() => false) };
      }
      const columns = ctx._columns;
      // All of the rows' columns, but not the shapes themselves: a map shows them.
      const found = spec.kolumner.length ? null : D.require('viz/leaflet').geometryColumn(columns); const shape = found && !/typ(e)?$/i.test(found) ? found : null;
      const wanted = spec.kolumner.length ? spec.kolumner.filter((n) => columns.some((c) => c.name === n)) : columns.map((c) => c.name).filter((n) => n !== shape || columns.length === 1);
      if (!wanted.length) return { caption: spec.rubrik, columns: [], rows: [], numeric: [], error: D.t('doc.err.columns', { columns: spec.kolumner.join(', ') }) };
      // A filter that cannot be used would let every row through, those it was to keep out as well.
      const lost = (spec.unread || []).concat(spec.filter.filter((f) => !columns.some((c) => c.name === f.field)).map((f) => `${f.field} ${f.op === 'contains' ? 'innehåller' : f.op} ${f.value}`));
      if (lost.length) return { caption: spec.rubrik, columns: [], rows: [], numeric: [], error: D.t('doc.err.filter', { filter: lost.join(', '), columns: columns.map((c) => c.name).slice(0, 20).join(', ') }) };
      const data = await vizData.fetchRows(ctx._datasetId, { fields: wanted, filters: ctx._filters.concat(spec.filter), limit: spec.topp, orderBy: spec.sortera ? spec.sortera.col : undefined, orderDir: spec.sortera ? spec.sortera.dir : undefined });
      const types = Object.fromEntries(columns.map((c) => [c.name, c.type]));
      const numeric = wanted.map((n) => types[n] === 'integer' || types[n] === 'number');
      return { caption: spec.rubrik, columns: wanted, rows: data.rows.map((r) => wanted.map((n) => fmtOf(r[n], columns.find((c) => c.name === n)))), numeric, total: data.total, missing: spec.kolumner.filter((n) => !wanted.includes(n)).concat(spec.sortera && !columns.some((c) => c.name === spec.sortera.col) ? [spec.sortera.col] : []) };
    }

    function pngSize(buf) {
      try { const v = new DataView(buf); return { width: v.getUint32(16), height: v.getUint32(20) }; } catch (_e) { return { width: 0, height: 0 }; }
    }
    /** A dataset's own picture, found by its name or short name. */
    async function resolveOwn(spec, ctx) {
      const ds = (await datasets.list()).find((d) => d.name === spec.name || d.shortName === spec.name);
      if (!ds) return { error: D.t('doc.err.dataset.gone', { name: spec.name }), caption: spec.name };
      const fits = spec.own === 'map' ? await D.require('viz/leaflet').drawable(ds.id) : ds.kind === spec.own;
      if (!fits) return { error: D.t('doc.err.dataset.kind', { name: spec.name }), caption: spec.name };
      return drawChart(await D.require('viz/suggest').ownChart(ds, spec.own), spec, ctx);
    }
    async function resolveChart(spec, ctx) {
      const list = await charts.list();
      const chart = list.find((c) => c.name === spec.name);
      if (!chart) return { error: D.t('doc.err.chart.gone', { name: spec.name }), caption: spec.name };
      return drawChart(chart, spec, ctx);
    }
    async function drawChart(chart, spec, ctx) {
      // R and Python charts render headless through their engines (viz/code-charts) like the other kinds. A dataset's own map
      // ({{karta}}, {{plan}}) is Dokument's (platform/tier): viz/leaflet draws its layers without service tiles, where viz/render
      // refuses a map chart below BIM och GIS; a saved chart ({{diagram}}) and {{modell}} keep that guard. `_ask` false (a flow
      // at start, docgen/generate) draws without asking for anything.
      const width = spec.opts.bredd || 720;
      const draw = spec.own === 'map' ? D.require('viz/leaflet').toBlob : render.toBlob;
      try {
        // A document's pages are white in the dark theme too.
        const blob = await D.require('viz/theme').onPaper(() => draw(chart, 'png', { width, height: spec.opts.hojd || undefined, scale: 2, extraFilters: ctx._filters.length ? ctx._filters : undefined, ask: ctx._ask, ai: ctx._ai, who: ctx._who }));
        const png = await blob.arrayBuffer();
        const size = pngSize(png);
        return { png, width: Math.round(size.width / 2) || width, height: Math.round(size.height / 2) || Math.round(width * 0.56), caption: chart.name };
      } catch (err) { return { error: D.t('doc.err.chart.render', { name: spec.name, message: (err && err.message) || err }), caption: spec.name }; }
    }

    /**
     * A picture from an image dataset as PNG, scaled to the requested width (default: at most 720 px). The context
     * dataset is searched first, then every other dataset of kind images; the stored preview is used.
     */
    async function findImage(spec, ctx) {
      const dsFiles = D.require('data/dataset-files');
      const candidates = [];
      if (ctx && ctx._datasetId) candidates.push(ctx._datasetId);
      for (const d of await datasets.list()) if (d.kind === 'images' && !candidates.includes(d.id)) candidates.push(d.id);
      for (const id of candidates) {
        try { const file = (await dsFiles.read(id, spec.name, 'preview')) || (await dsFiles.read(id, spec.name, 'original')); if (file) return { file, id }; } catch (_err) { /* the next */ }
      }
      return null;
    }
    async function resolveImage(spec, ctx) {
      const found = await findImage(spec, ctx); const file = found && found.file;
      if (!file) return { error: D.t('doc.err.image.missing', { name: spec.name }), caption: spec.name };
      try {
        const bitmap = await createImageBitmap(new Blob([file.bytes], { type: file.type }));
        try {
          const width = Math.min(spec.opts.bredd || 720, bitmap.width) || bitmap.width;
          const height = spec.opts.hojd || Math.round(bitmap.height * width / bitmap.width);
          const canvas = document.createElement('canvas'); canvas.width = width * 2; canvas.height = height * 2;
          const g = canvas.getContext('2d'); g.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
          const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
          return { png: await blob.arrayBuffer(), width, height, caption: spec.name };
        } finally { bitmap.close(); }
      } catch (err) { return { error: D.t('doc.err.image.render', { name: spec.name, message: (err && err.message) || err }), caption: spec.name }; }
    }

    /** What a tag reads of another dataset than the document's own, in words for the person, or ''. @param {any} spec @param {any} ctx */
    async function awayOf(spec, ctx) {
      const own = ctx._ownId || ctx._datasetId; const all = await datasets.list();
      const chart = spec.image || spec.own ? null : (await charts.list()).find((c) => c.name === spec.name); const image = spec.image ? await findImage(spec, ctx) : null;
      const id = chart ? chart.datasetId : image ? image.id : spec.own ? (all.find((d) => d.name === spec.name || d.shortName === spec.name) || {}).id : null;
      if (!id || id === own) return '';
      const ds = all.find((d) => d.id === id); return ds && ds.name !== spec.name ? `${ds.name} (${spec.name})` : spec.name;
    }
    /** Refuses a template that cannot be read, such as one with a section that is never closed. @param {string} body */
    async function parsed(body) { const M = await ensureMustache(); try { return M.parse(String(body)); } catch (err) { throw new Error(D.t('doc.err.template', { message: (err && err.message) || err })); } }
    /**
     * The placeholders that name nothing in the context: Mustache writes nothing in their place and says nothing of it. Sections may
     * name what is not there, which is how a template asks for it. @param {any[]} tokens @param {any} ctx @returns {string[]}
     */
    function unknownTags(tokens, ctx) {
      const out = new Set();
      const has = (/** @type {any[]} */ stack, /** @type {string} */ name) => { const [first, ...rest] = name.split('.'); const at = stack.find((x) => x && typeof x === 'object' && first in x); if (!at) return { there: false, value: undefined }; let v = at[first]; for (const k of rest) { if (v === null || typeof v !== 'object' || !(k in v)) return { there: false, value: undefined }; v = v[k]; } return { there: true, value: v }; };
      const walk = (/** @type {any[]} */ list, /** @type {any[]} */ stack) => {
        for (const [type, name, , , inner] of list) {
          if (type === '#') { const v = has(stack, name).value; const one = Array.isArray(v) ? v[0] : v; if (one) walk(inner, [one].concat(stack)); } else if (type === '^') { const v = has(stack, name).value; if (!v || (Array.isArray(v) && !v.length)) walk(inner, stack); }
          else if ((type === 'name' || type === '&' || type === '{') && name !== '.' && !has(stack, name).there) out.add(`{{${name}}}`);
        }
      };
      walk(tokens, [ctx]); return Array.from(out);
    }

    /**
     * Resolve tags, run Mustache. Returns the rendered text (with block tokens) and the resolved blocks. Pictures the context has
     * resolved already (`_images`, say the photo of each finding, whose tokens are values in the context) come first.
     * @returns {Promise<{text: string, tables: any[], images: any[], unknown: string[]}>} unknown: the tags that name nothing
     */
    async function renderTemplate(body, ctx) {
      const M = await ensureMustache();
      const tableSpecs = []; const chartSpecs = [];
      const given = ctx && Array.isArray(ctx._images) ? ctx._images : [];
      const imageToken = () => `\n${TOKEN}IMAGE:${given.length + chartSpecs.length - 1}${TOKEN}\n`;
      let text = String(body || '');
      if (/\{\{[#^]?(diagram|har_diagram)\}\}/.test(text)) {
        const own = (await charts.list()).filter((c) => c.datasetId === ctx._datasetId && !['r', 'python'].includes(c.kind) && !/["}]/.test(c.name));
        ctx = Object.assign({}, ctx, { har_diagram: own.length > 0 });
        text = text.replace(RE_OWN_CHARTS, () => own.map((c) => `{{diagram "${c.name}"}}`).join('\n\n'));
      }
      text = text.replace(RE_TABLE, (m, spec) => { tableSpecs.push(spec); return `\n${TOKEN}TABLE:${tableSpecs.length - 1}${TOKEN}\n`; });
      text = text.replace(RE_CHART, (m, name, rest) => { chartSpecs.push({ name, opts: parseChartOptions(rest) }); return imageToken(); });
      text = text.replace(RE_IMAGE, (m, name, rest) => { chartSpecs.push({ name, image: true, opts: parseChartOptions(rest) }); return imageToken(); });
      text = text.replace(RE_OWN, (m, tag, name, rest) => { chartSpecs.push({ name, own: OWN_KIND[tag], opts: parseChartOptions(rest) }); return imageToken(); });
      text = text.replace(RE_PAGEBREAK, `\n${TOKEN}PAGEBREAK${TOKEN}\n`);
      // The caption is text of the template as well: "Rader för {{grupp}}" is filled in like the rest.
      const specs = tableSpecs.map(parseTableSpec); const captions = specs.map((s) => s.rubrik).join('\n');
      try { for (const s of specs) if (s.rubrik.includes('{{')) s.rubrik = M.render(s.rubrik, ctx).split(BREAK).join(' ').replace(/\s+/g, ' ').trim(); } catch (err) { throw new Error(D.t('doc.err.template', { message: (err && err.message) || err })); }
      const tables = []; for (const spec of specs) tables.push(await resolveTable(spec, ctx));
      // A template from somebody else reads other datasets only when the person has said yes (docgen/generate).
      if (ctx && ctx._others) {
        for (const spec of chartSpecs) spec.away = await awayOf(spec, ctx);
        const away = Array.from(new Set(chartSpecs.map((s) => s.away).filter(Boolean)));
        if (away.length && await ctx._others(away)) for (const spec of chartSpecs) spec.away = '';
      }
      const images = given.slice(); for (const spec of chartSpecs) images.push(spec.away ? { error: D.t('doc.err.others', { name: spec.name }), caption: spec.name } : spec.image ? await resolveImage(spec, ctx) : spec.own ? await resolveOwn(spec, ctx) : await resolveChart(spec, ctx));
      const unknown = unknownTags(await parsed(text + '\n' + captions), ctx);
      let rendered;
      try { rendered = M.render(text, ctx, {}, { escape: ctx && ctx._raw ? asText : (/** @type {any} */ s) => String(s) }); } catch (err) { throw new Error(D.t('doc.err.template', { message: (err && err.message) || err })); }
      rendered = rendered.split('\n').map((line) => (line.includes(BREAK) ? line.split(BREAK).join(/^\s*\|/.test(line) ? ' ' : '\n') : line)).join('\n');
      return { text: rendered, tables, images, unknown };
    }

    return { buildContext, codebookContext, literalContext, renderTemplate, parsed, parseTableSpec, parseChartOptions, resolveTable, resolveChart, resolveImage, ensureMustache, TOKEN, fmt };
  });
})();
