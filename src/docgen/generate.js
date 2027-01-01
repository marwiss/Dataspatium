// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Generate documents from a template and a dataset in HTML, Word, PDF, Markdown or LaTeX, preview them
 * as DOM, and run batches (one document per group value) into a ZIP. A context with tables gives an Excel file as well.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('docgen/generate', ['docgen/template', 'docgen/findings', 'docgen/markdown', 'docgen/builders', 'docgen/builders-office', 'viz/data', 'platform/storage/zip', 'platform/files', 'docgen/control-plan-doc', 'data/credit'], (template, findings, markdown, builders, office, vizData, zip, files, controlPlanDoc, credit) => {
    const FORMATS = [
      { id: 'html', label: D.t('doc.format.html'), ext: 'html', mime: 'text/html;charset=utf-8' },
      { id: 'docx', label: 'Word (DOCX)', ext: 'docx', mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' },
      { id: 'pdf', label: 'PDF', ext: 'pdf', mime: 'application/pdf' },
      { id: 'md', label: 'Markdown', ext: 'md', mime: 'text/markdown;charset=utf-8' },
      { id: 'tex', label: D.t('doc.format.tex'), ext: 'zip', mime: 'application/zip' },
    ];

    /** The tables of a document as an Excel file, for the contexts that have them (`_tables`). */
    const WORKBOOK = { id: 'xlsx', label: D.t('doc.format.xlsx'), ext: 'xlsx', mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' };
    const WITH_TABLES = ['material-passport'];
    /** The formats a template can be made in. @param {any} [doc] */
    const formatsFor = (doc) => (doc && WITH_TABLES.includes(doc.context) ? FORMATS.concat(WORKBOOK) : FORMATS);
    /** A context's tables as an Excel file. @param {any[]} tables @returns {Promise<Blob>} */
    async function workbook(tables) {
      const most = 1048575; if (tables.some((x) => x.rows.length > most)) throw new Error(D.t('export.err.xlsx.size', { rows: most, columns: 16384 }));
      const cell = (v) => (typeof v === 'string' && v.length > 32767 ? v.slice(0, 32766) + '…' : v);
      return D.require('io/spreadsheet-writer').write(tables.map((x) => ({ name: x.name.slice(0, 31), rows: [x.columns.map((c) => c.label)].concat(x.rows.map((r) => r.map(cell))) })));
    }

    /** What cleans the texts of a document made for a handover. @param {any} doc @param {string} datasetId @param {any} options */
    const handoverCleaner = async (doc, datasetId, options) => (await D.ensure(['share'], () => D.require('data/handover-texts'))).cleanerOf(doc.context, datasetId, options.reviewed);

    /**
     * Template + dataset -> document model. A report of findings (DS-55) belongs to BIM och GIS with the models: below it the
     * template is refused in the tier's words wherever it is generated from (a flow, a command, the bridge, Exportera).
     * `ask: false` (a flow at start): the charts in the template are drawn without asking for anything. `problems` are the texts of
     * the charts and pictures that could not be drawn (the document shows them in their place), so a flow can say them too.
     * A document made for a handover (`doc.context`) is cleaned by the person's choices, `reviewed` (ui/share/review.handover), or by
     * the safe default without any (data/handover-texts, P-1142).
     * The template's own words go the same way, and `cleaned` is how many texts became others (P-1202).
     * @returns {Promise<{ast: any, ctx: any, problems: string[], cleaned: number}>}
     */
    async function buildAst(doc, datasetId, options = {}) {
      if (doc.findings || doc.controlplan || doc.context) D.require('platform/tier').guard('kind:model');
      // A control plan's template gets the plan of the model (the copies the review let go, `options.points`).
      let ctx = doc.context ? await D.require('docgen/' + doc.context).context(datasetId, options) : doc.controlplan ? await controlPlanDoc.context(datasetId, options) : doc.findings ? await findings.context(datasetId, options, doc.body) : doc.codebook ? await template.codebookContext(datasetId, options) : await template.buildContext(datasetId, options);
      let body = doc.body; let cleaned = 0;
      if (doc.context) {
        const clean = await handoverCleaner(doc, datasetId, options); const texts = D.require('data/handover-texts');
        const got = await texts.apply(ctx, clean); const words = await texts.applyBody(body, clean);
        ctx = Object.assign(got.context, { _clean: clean }); body = words.body; cleaned = got.changed + words.changed;
      }
      if (options.ask === false) ctx._ask = false;
      if (options.ai) { ctx._ai = true; ctx._who = options.who; } // whose Python or R its charts are drawn in (viz/code-charts)
      const documents = D.require('docgen/documents'); const kept = doc.id ? await documents.get(doc.id) : null;
      if (doc.received || (kept && kept.received)) { ctx._ownId = datasetId; ctx._others = (/** @type {string[]} */ names) => mayRead(kept || doc, names, options); }
      const rendered = await template.renderTemplate(body, ctx);
      const problems = Array.from(new Set((rendered.images || []).concat(rendered.tables || []).filter((i) => i && i.error).map((i) => String(i.error))));
      for (const x of rendered.tables || []) if (x.missing && x.missing.length) problems.push(D.t('doc.err.columns.left', { columns: x.missing.join(', ') }));
      // A tag that names nothing leaves an empty place. The templates of models and findings ask for what may not be there.
      if (!doc.context && !doc.controlplan && !doc.findings && rendered.unknown.length) problems.push(D.t('doc.err.tags', { tags: rendered.unknown.join(', '), table: '{{#tabell}}{{/tabell}}', chart: '{{diagram "Namn"}}', rows: '{{antal_rader}}' }));
      // The source's terms ask to be credited wherever its data are used: a template that says nothing of it gets it last (P-2474).
      const from = credit.of(ctx._meta || (doc.context ? await D.require('data/datasets').get(datasetId) : null)); const plain = (/** @type {any} */ s) => String(s).replace(/\\(?=[\\`*_[\]|#>+.)-])|\s/g, '');
      if (from) {
        // In a document made for a handover the credit goes through the same cleaning as its other texts (P-2487).
        const [who, all] = ctx._clean ? await ctx._clean([from.attribution, credit.words(from)]) : [from.attribution, credit.words(from)];
        if (!plain(rendered.text).includes(plain(who))) rendered.text += `\n\n*${D.t('raster.field.attribution')}: ${markdown.literal(all)}.*\n`;
      }
      return { ast: markdown.parse(rendered.text, rendered), ctx, problems, cleaned };
    }

    /**
     * The templates that a dataset can fill: a report of findings needs findings, a control plan's a model with a plan, and the ones with a context
     * of their own what that context reads. The others are filled from any dataset. @param {any[]} docs @param {any} meta @returns {Promise<any[]>}
     */
    async function fitting(docs, meta) {
      const model = D.require('data/model').isModel(meta) && !D.require('data/model').isDxf(meta);
      const planned = model && docs.some((d) => d.controlplan) && await D.require('data/control-plan').has(meta.id);
      const required = docs.some((d) => d.context === 'requirements-doc') && !!(await D.require('data/delivery-plan').kindOf(meta));
      const compared = findings.isComparison(meta);
      const found = docs.some((d) => d.findings) && (findings.isFindings(meta) || (!meta.kind || meta.kind === 'table') && findings.hasFindingColumns((await D.require('data/datasets').columns(meta.id)).map((/** @type {any} */ c) => c.name)));
      return docs.filter((d) => (d.controlplan ? planned : d.context ? (d.context === 'requirements-doc' ? required : model) : d.findings ? found && (!d.builtin || compared === (d.id === findings.COMPARISON)) : true));
    }

    /** What a template needs that `fitting` leaves out, as the formats say it (E2). @param {any} doc @returns {string} a key, '' for one filled from any dataset */
    const needOf = (doc) => (doc.controlplan ? 'doc.needs.plan' : doc.context === 'requirements-doc' ? 'doc.needs.requirements' : doc.context ? 'doc.needs.model' : !doc.findings ? '' : doc.id === findings.COMPARISON ? 'doc.needs.comparison' : 'doc.needs.findings');

    /** The questions that stand, so that a preview and a document made meanwhile share one. @type {Map<string, Promise<boolean>>} */
    const asking = new Map();
    /**
     * Whether a received template may read the other datasets it names (P-3226): asked once per template, and the answer is kept with it. Where
     * nobody can be asked it is no, and nothing is kept. @param {any} doc @param {string[]} names @param {any} options
     */
    async function mayRead(doc, names, options) {
      if (typeof doc.others === 'boolean') return doc.others;
      if (options.ask === false) return false;
      const id = String(doc.id || '');
      if (!asking.has(id)) {
        asking.set(id, (async () => {
          const yes = (await D.require('ui/overlays').dialog.confirm(...D.require('ui/careful').of('template.others', { name: String(doc.name || '').slice(0, 80), datasets: names.join(', ') }))) === true;
          if (id) await D.require('docgen/documents').others(id, yes);
          return yes;
        })().finally(() => asking.delete(id)));
      }
      return /** @type {Promise<boolean>} */ (asking.get(id));
    }

    /** What a run nobody could review took away, for its log; the names themselves are not said. @param {any} doc @param {number} n */
    const cleanedWords = (doc, n) => D.t('doc.cleaned', { name: doc.name, n });

    /**
     * Generate one document.
     * @returns {Promise<{blob: Blob, filename: string, format: string, problems: string[], cleaned: number}>} problems: charts and pictures not
     *   drawn, and that names and contact data were taken away when nobody could be asked; cleaned: in how many texts
     */
    async function generate(doc, datasetId, format, options = {}) {
      const fmt = formatsFor(doc).find((f) => f.id === format);
      if (!fmt) throw new Error(D.t('err.unknown.format', { format }));
      const { ast, ctx, problems, cleaned } = await buildAst(doc, datasetId, options);
      // The names outside the text, without the marks that make a context's values literal in it.
      const bare = (/** @type {any} */ v) => (ctx._raw ? String(v || '') : markdown.unescaped(v || ''));
      const wanted = [options.title || markdown.title(ast) || doc.name, options.filename || `${doc.name} ${bare(ctx.datamangd)}${ctx.grupp ? ' ' + bare(ctx.grupp) : ''}`].map(String);
      const [title, baseName] = ctx._clean ? await ctx._clean(wanted) : wanted;
      if (cleaned && !options.reviewed) problems.push(cleanedWords(doc, cleaned));
      let blob;
      if (format === 'html') blob = new Blob([builders.toHtml(ast, { title })], { type: fmt.mime });
      else if (format === 'docx') blob = await office.toDocx(ast, { title, description: D.t('doc.created.from', { name: bare(ctx.datamangd) }) });
      else if (format === 'xlsx') blob = await workbook(ctx._tables);
      else if (format === 'pdf') blob = await office.toPdf(ast, { title });
      else if (format === 'md') {
        const md = builders.toMarkdown(ast);
        if (Object.keys(md.figures).length) { const f = Object.assign({ [files.safeName(baseName, 'md')]: md.text }, md.figures); blob = await zip.createZip(f, { level: 6 }); return { blob, filename: files.safeName(baseName, 'zip'), format, problems, cleaned }; }
        blob = new Blob([md.text], { type: fmt.mime });
      } else {
        const tex = builders.toLatex(ast, { title, date: ctx.datum });
        blob = await zip.createZip(Object.assign({ 'main.tex': tex.text }, tex.figures), { level: 6 });
      }
      return { blob, filename: files.safeName(baseName, fmt.ext), format, problems, cleaned };
    }

    /** DOM preview of the document. */
    async function preview(doc, datasetId, options = {}) {
      const { ast, ctx } = await buildAst(doc, datasetId, options);
      return { el: builders.toDom(ast), ast, ctx };
    }

    /**
     * One document per value of a column, packed in a ZIP with a manifest. `problems`: what the documents could not show.
     * @param {any} doc @param {string} datasetId
     * @param {{groupColumn: string, format: string, pattern?: string, limit?: number, signal?: AbortSignal, onProgress?: Function, ask?: boolean, ai?: boolean, who?: string, reviewed?: any}} options
     */
    async function batch(doc, datasetId, options) {
      const all = await vizData.distinctValues(datasetId, options.groupColumn, 1e6);
      const values = all.slice(0, options.limit || 500);
      if (!values.length) throw new Error(D.t('doc.err.group.empty'));
      const fmt = formatsFor(doc).find((f) => f.id === options.format) || FORMATS[0];
      const out = {}; const names = []; const errors = []; const problems = new Set();
      // The values past the limit get no document, and that is told.
      const left = all.length > values.length ? D.t('viz.batch.left', { n: values.length, all: all.length }) : '';
      if (left) problems.add(left);
      // Two values can give the same file name (A/B and A:B, or a pattern without the group): every document has its own.
      const taken = new Set();
      const free = (name) => { let n = files.safeName(name); for (let k = 2; taken.has(n.toLowerCase()); k++) n = `${files.safeName(name).slice(0, 74)} (${k})`; taken.add(n.toLowerCase()); return n; };
      // The groups' values name the files and stand in the manifest, so they are cleaned with a document made for a handover.
      const clean = doc.context ? await handoverCleaner(doc, datasetId, options) : null;
      const of = (await D.require('data/datasets').columns(datasetId)).find((c) => c.name === options.groupColumn); const named = values.map((v) => vizData.labelOf(v, of ? of.type : ''));
      const shown = clean ? await clean(named) : named;
      const docName = clean ? (await clean([String(doc.name)]))[0] : doc.name;
      let done = 0; let cleaned = 0;
      for (const [at, value] of values.entries()) {
        if (options.signal && options.signal.aborted) throw Object.assign(new Error('Avbrutet.'), { kind: 'aborted' });
        try {
          const name = free(String(options.pattern || '{dokument}-{grupp}').replace('{dokument}', () => docName).replace('{grupp}', () => String(shown[at])));
          const result = await generate(doc, datasetId, fmt.id, { group: { column: options.groupColumn, value }, filename: name, ask: options.ask, ai: options.ai, who: options.who, reviewed: options.reviewed });
          cleaned += result.cleaned;
          for (const p of result.problems) if (!result.cleaned || p !== cleanedWords(doc, result.cleaned)) problems.add(p);
          const bytes = new Uint8Array(await result.blob.arrayBuffer());
          if (result.filename.endsWith('.zip') && fmt.id !== 'tex' && fmt.id !== 'md') { out[result.filename] = bytes; }
          else if (fmt.id === 'tex' || (fmt.id === 'md' && result.filename.endsWith('.zip'))) {
            // Nested archives are unpacked into one folder per group.
            const inner = await zip.readZip(result.blob);
            const folder = files.safeName(name);
            for (const [path, data] of Object.entries(inner)) out[`${folder}/${path}`] = data;
          } else out[result.filename] = bytes;
          names.push(result.filename);
        } catch (err) { errors.push({ group: shown[at], message: (err && err.message) || String(err) }); }
        done++;
        if (options.onProgress) options.onProgress({ done, total: values.length, value });
      }
      if (!names.length) throw new Error(D.t('doc.err.none.created', { message: errors[0] ? errors[0].message : '' }));
      out['manifest.json'] = new TextEncoder().encode(JSON.stringify({ app: 'Dataspatium', kind: 'document-batch', template: docName, dataset: datasetId, groupColumn: options.groupColumn, format: fmt.id, groups: values.length, files: names, errors, created: new Date().toISOString() }, null, 2));
      const blob = await zip.createZip(out, { level: 6 });
      // What the documents could not show (a chart not drawn, a group whose document failed), once each, for a flow's log.
      if (cleaned && !options.reviewed) problems.add(cleanedWords(doc, cleaned));
      for (const e of errors) problems.add(`${e.group}: ${e.message}`);
      return { blob, count: names.length, files: names, errors, left, problems: Array.from(problems) };
    }

    return { FORMATS, formatsFor, fitting, needOf, buildAst, generate, preview, batch };
  });
})();
