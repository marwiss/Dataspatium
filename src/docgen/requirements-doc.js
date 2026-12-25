// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The requirements on the information in a procurement as a document (P-1095): what is to be delivered, when, in which format and how
 * it is checked, for a reader who opens no IDS file. The context of the built-in template Kravdokument (docgen/documents), from a
 * delivery plan (data/delivery-plan) with the IDS files it names, from a matrix of the information need (data/loin-matrix) or from one
 * IDS file. The requirements are the files' own words; what the plan does not say is listed, and nothing is made up. The context
 * holds the names and texts as they are; docgen/generate cleans it by the review (data/handover-texts). Every value is literal text for
 * the Markdown (docgen/markdown.literal). Nothing is sent.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('docgen/requirements-doc', ['docgen/markdown', 'data/datasets', 'data/loin', 'data/delivery-plan', 'data/loin-matrix', 'ui/i18n'], (markdown, datasets, loin, plan, matrix, i18n) => {
    const t = (k, p) => i18n.t(k, p); const lit = markdown.literal; const n = (v) => i18n.formatNumber(Number(v) || 0);
    /** The most specifications of a file and rows of a matrix in the document; the rest are counted. */
    const MOST = 500;
    const PARTIES = ['leverantor', 'mottagare'];
    /** How the geometry is told in a matrix: the five aspects of ISO 7817-1, the level and the words. */
    const GEOMETRY = ['standard', 'beteckning', 'lod', 'uppbyggnad', 'detaljering', 'dimensionalitet', 'lage', 'utseende', 'parametrik', 'geometri'];
    const str = (v) => (v === null || v === undefined ? '' : String(v)).trim();
    /** A value on one line of a table, its parts with a semicolon between. @param {any} v */
    const cell = (v) => lit(str(v).split(/\s*\n\s*/).filter(Boolean).join('; ').replace(/\s+/g, ' '));

    /** The names of who delivers, receives and asks, as the plan and its files have them, for the review. @param {string} id @returns {Promise<string[]>} */
    async function partiesOf(id) {
      const got = await plan.read(id); const { found } = await plan.idsOf(got.deliveries, await datasets.get(id)); const out = new Set();
      for (const d of got.deliveries) for (const c of PARTIES) if (d[c]) out.add(d[c]);
      for (const m of new Set(found.values())) { const actor = (await loin.needsOf(m.id)).actor; if (actor) out.add(actor); }
      return Array.from(out);
    }
    /** One IDS file's part of the document. @param {any} meta */
    async function fileOf(meta) {
      const needs = await loin.needsOf(meta.id); const info = meta.ids || {};
      const names = (await datasets.columns(meta.id)).map((c) => c.name); const rows = await datasets.allRows(meta.id);
      const get = (row, c) => (names.includes(c) ? str(row[names.indexOf(c)]) : '');
      const specs = rows.slice(0, MOST).map((r) => { const c = get(r, 'kardinalitet'); return { nr: cell(get(r, 'nr')), namn: cell(get(r, 'namn') || t('ids.spec.unnamed')), krav_slag: lit(c && i18n.has('ids.cardinality.' + c) ? t('ids.cardinality.' + c) : c),
        galler: cell(get(r, 'tillampning')), krav: cell(get(r, 'krav')), beskrivning: cell(get(r, 'beskrivning')), instruktioner: cell(get(r, 'instruktioner')), geometri: cell(get(r, 'geometri') || t('loin.unset')), dokumentation: cell(get(r, 'dokumentation') || t('loin.unset')) }; });
      return { namn: cell(meta.name), fil: cell(needs.files[0]), version: cell(info.version), datum: cell(info.date), syfte: cell(needs.purpose), milstolpe: cell(needs.milestone), aktor: cell(needs.actor),
        ifc: lit((await plan.versionsOf(meta.id)).join(', ')), specifikationer: specs, antal: n(rows.length), fler: rows.length > MOST ? lit(t('reqdoc.more', { n: n(rows.length - MOST) })) : '',
        open: needs.specs.filter((s) => !s.geometry && !s.documentation).length };
    }
    /** The rows of a matrix as the document has them. @param {string[]} names @param {any[][]} rows */
    function needsOfMatrix(names, rows) {
      const get = (row, c) => (names.includes(c) ? str(row[names.indexOf(c)]) : '');
      return rows.slice(0, MOST).map((r) => ({ element: cell(get(r, 'element')), klassifikation: cell(get(r, 'klassifikation')), skede: cell(get(r, 'skede')), syfte: cell(get(r, 'syfte')), egenskap: cell(get(r, 'egenskap')),
        geometri: cell(GEOMETRY.map((c) => (get(r, c) ? `${t('loin.matrix.col.' + c)}: ${get(r, c)}` : '')).filter(Boolean).join('; ')), dokument: cell(get(r, 'dokument')), ids_fil: cell(get(r, 'ids_fil')) }));
    }
    /** A gap in words. @param {any} g data/delivery-plan gapsOf's */
    const gapWords = (g) => t('deliveryplan.gap.' + g.code, { rows: g.rows.join(', '), files: g.files || '' });
    /** What the deliveries do not say, in words. @param {string} id @returns {Promise<string[]>} */
    async function gapsOf(id) { const got = await plan.read(id); return plan.gapsOf(got.deliveries, (await plan.idsOf(got.deliveries, await datasets.get(id))).missing).map(gapWords); }

    /**
     * The context of the template. @param {string} id a delivery plan, a matrix of the information need or an IDS file
     */
    async function context(id) {
      const meta = await datasets.get(id);
      if (!meta) throw new Error(t('err.dataset.gone'));
      const got = await plan.read(id);
      if (!got.kind) throw new Error(t('reqdoc.err.source', { columns: plan.NEEDED.join(', ') }));
      const { found, missing } = await plan.idsOf(got.deliveries, meta);
      const files = []; for (const m of new Map(Array.from(found.values()).map((x) => [x.id, x])).values()) if (got.deliveries.some((d) => plan.listOf(d.ids_fil).some((x) => (found.get(x.toLowerCase()) || {}).id === m.id))) files.push(await fileOf(m));
      const how = (d) => [d.ids_fil ? t('reqdoc.check.ids', { files: plan.listOf(d.ids_fil).join(', ') }) : '', d.kontroll].filter(Boolean).join('; ');
      const list = (rows) => ({ finns: rows.length > 0, rader: rows }); const open = files.reduce((s, f) => s + f.open, 0);
      const gaps = plan.gapsOf(got.deliveries, missing).map(gapWords).concat(open ? [t('reqdoc.gap.loin', { n: n(open) })] : []);
      return {
        titel: lit(t('reqdoc.title', { name: meta.name })), namn: cell(meta.name), datamangd: cell(meta.name), beskrivning: cell(meta.description), app: 'Dataspatium ' + D.version, datum: new Date().toISOString().slice(0, 10),
        leveranser: got.deliveries.map((d, i) => ({ nr: String(i + 1), leverans: cell(d.leverans), innehall: cell(d.innehall), skede: cell(d.skede), datum: cell(d.datum) || lit(t('reqdoc.unsaid')), format: cell(d.format) || lit(t('reqdoc.unsaid')),
          leverantor: cell(d.leverantor), mottagare: cell(d.mottagare), kontroll: cell(how(d)) || lit(t('reqdoc.unsaid')) })),
        antal: n(got.deliveries.length), filer: list(files), behov: list(got.kind === 'matrix' ? needsOfMatrix(got.names, got.rows) : []), fler_behov: got.rows.length > MOST ? lit(t('reqdoc.more', { n: n(got.rows.length - MOST) })) : '',
        luckor: list(gaps.map((x) => ({ text: lit(x) }))), _datasetId: id,
      };
    }
    return { MOST, partiesOf, gapsOf, context };
  });
})();
