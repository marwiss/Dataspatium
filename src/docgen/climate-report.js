// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The basis for a climate declaration as a document (P-860; analysis/climate-declaration `build`): the building and its property as
 * the model has them, the gross floor area, the figures per category and stage in kg CO₂e and per square metre, what Boverket's form asks for in its own order (P-861), the energy of the
 * building site, the specific climate data, the coverage, the sources and the points that are open. It is the builder's own basis,
 * kept for five years (förordning 2021:789, 12 §): the app sends nothing to Boverket, and the declaration is handed in on
 * Boverket's form. Markdown first, then Word, PDF or HTML with the app's builders, which escape everything.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('docgen/climate-report', ['docgen/markdown', 'analysis/climate', 'analysis/climate-declaration', 'ui/i18n', 'data/ruleset-choice', 'data/element-standing'], (markdown, climate, declaration, i18n, choice, standing) => {
    const t = i18n.t;
    const lit = markdown.literal;
    const FORMATS = ['docx', 'pdf', 'html'];
    const cell = (v) => lit(String(v === null || v === undefined ? '' : v).replace(/\r?\n/g, ' '));
    const num = (v, d = 1) => (typeof v === 'number' && Number.isFinite(v) ? i18n.formatNumber(v, { maximumFractionDigits: d }) : '–');
    /** A table; the columns from `from` on are numbers. */
    const table = (head, rows, from = head.length) => [`| ${head.map(cell).join(' | ')} |`, `| ${head.map((_, i) => (i >= from ? '---:' : '---')).join(' | ')} |`].concat(rows.map((r) => `| ${r.map(cell).join(' | ')} |`)).join('\n');
    const title = (d) => t('climate.report.title', { name: d.name });

    /** @param {any} d climate-declaration's build @returns {string} */
    function text(d) {
      const S = (k) => `## ${lit(t('climate.section.' + k))}`;
      const shown = d.groups.filter((g) => climate.DECLARED.includes(g.group) || g.group === 'energi' || g.group === 'total');
      const none = t('climate.fact.none');
      const out = [`# ${lit(title(d))}`, '', lit(t('climate.report.created', { date: i18n.formatDateTime(new Date()) })), '', lit(t('climate.report.send')), '', lit(t('climate.report.keep')), '',
        S('building'), '', table([t('climate.dcol.uppgift'), t('climate.report.inmodel')], [
          [t('climate.fact.building'), d.facts.buildings.join('; ') || none], [t('climate.fact.property'), d.facts.property || none], [t('climate.fact.address'), d.facts.address || none], [t('climate.fact.project'), d.facts.project || none],
          [t('climate.area'), d.area.value === null ? d.area.text : `${num(d.area.value)} m² (${d.area.text})`], [t('climate.fact.version'), declaration.versionText(d) || none], [t('climate.fact.state'), declaration.stateOf(d)]]), '',
        ...(d.builder ? [S('builder'), '', table([t('climate.dcol.uppgift'), t('climate.dcol.text')], declaration.BUILDER.map((k) => [t('climate.builder.' + k), d.builder[k] || t('climate.builder.none')])), ''] : []),
        S('result'), '', lit(d.area.value === null ? t('climate.area.nofigure') : d.figures.perArea !== null ? t('climate.report.uplifted', { value: num(d.figures.perArea), coverage: num(d.figures.coverage) }) : t('climate.report.figure', { value: num(d.total.perArea, 2) })), '',
        table([t('climate.col.kategori'), 'A1–A3', 'A4', 'A5', t('climate.stage.total'), t('climate.col.per_m2')], shown.map((g) => [g.label, g.group === 'energi' ? '–' : num(g.a1a3), g.group === 'energi' ? '–' : num(g.a4), num(g.a5), num(g.total), num(g.perArea, 2)]), 1), '', lit(t('climate.report.units') + ' ' + t('climate.note.uplift')), '',
        S('form'), '', lit(t('climate.form.report')), ''];
      for (const g of d.form) out.push(`### ${lit(g.label)}`, '', table([t('climate.dcol.uppgift'), t('climate.form.value')], g.lines.map((x) => [x.label + (x.must ? ' *' : ''), x.value === null ? x.text : [i18n.formatNumber(x.value, { maximumFractionDigits: 1 }), x.unit].filter(Boolean).join(' ')])), '');
      out.push(S('energy'), '');
      if (d.energy.rows.length) out.push(table([t('climate.energy.resource'), t('climate.col.mangd'), t('climate.col.enhet'), 'kg CO₂e'], d.energy.rows.map((e) => [e.resource ? e.resource.name : e.id, num(e.amount, 2), e.unit, e.gwp === null ? t('climate.energy.uncounted') : num(e.gwp)])), '');
      else out.push(lit(t('climate.open.energy')), '');
      out.push(S('data'), '', lit(t('climate.report.data', { value: t('climate.value.' + d.value).toLowerCase() })), '', d.total.specificShare === null ? '' : lit(t('climate.report.specific', { share: num(d.total.specificShare) })), '');
      if (d.epds.length) out.push(table([t('impact.epd.number'), t('climate.epd.value'), t('climate.epd.indicator'), t('climate.epd.waste.short'), t('climate.col.poster')], d.epds.map((u) => [declaration.epdName(u.epd.number), `${num(u.epd.perUnit, 4)} kg CO₂e/${t('impact.unit.' + u.epd.unitId)}`, u.epd.indicator, t(u.epd.waste ? 'common.yes' : 'common.no'), i18n.formatNumber(u.rows)])), '');
      const shared = d.epds.filter((u) => u.whole);
      if (shared.length) out.push(lit(t('climate.report.whole')), '', table([t('impact.epd.number'), t('climate.col.element'), t('climate.col.poster'), 'A1–A3 (kg CO₂e)'], shared.map((u) => [declaration.epdName(u.epd.number), i18n.formatNumber(u.whole.elements), i18n.formatNumber(u.whole.rows), num(u.whole.a1a3)]), 1), '');
      if (d.transports.length) out.push(lit(t('climate.report.transport')), '', table([t('climate.col.material'), t('climate.transport'), t('climate.quantity.mass'), 'A4 (kg CO₂e)'], d.transports.map((x) => [x.label, x.text + (x.reason ? ` (${t('climate.transport.why.' + x.reason)})` : ''), num(x.mass), num(x.a4)]), 2), '');
      if (d.against) {
        // The two versions' figures and the quantities that changed, as analysis/quantity-diff gives them.
        const part = (x, texts) => (x.rows.length ? table(x.columns.map((c) => c.label), x.rows.map((r) => r.map((v, i) => (i < texts ? v : num(v, 3)))), texts) : lit(t('climate.against.same')));
        out.push(`## ${lit(t('climate.against.title', { name: d.against.label }))}`, '', lit(t('climate.against.note')), '', part(d.against.figures, 3), '', part(d.against.quantities, 4), '');
      }
      out.push(S('coverage'), '', table([t('climate.dcol.uppgift'), t('climate.col.poster')], [['rows', d.rows], ['complete', d.complete], ['noquantity', d.noQuantity], ['noresource', d.noResource]].concat(d.solid ? [['solid', d.solid]] : []).map(([k, v]) => [t('climate.coverage.' + k), i18n.formatNumber(/** @type {number} */ (v))]), 1), '',
        ...(d.left.n ? [`## ${lit(t('standing.section'))}`, '', standing.lines(d.left).concat([t('standing.rule.SE')]).map((x) => `- ${lit(x)}`).join('\n'), ''] : []),
        S('open'), '', d.open.map((p) => `- ${lit(declaration.words(p))}`).join('\n'), '',
        S('source'), '', lit(declaration.sourceOf(d)), '', lit(t('climate.report.law')), '', lit(choice.basis(choice.figures('climate'), 'climate', t)), '', lit(t('climate.report.verify')), '');
      return out.join('\n');
    }
    /** A report's Markdown as a document. @param {string} source @param {string} name its title @param {string} format docx, pdf or html @returns {Promise<Blob>} */
    async function write(source, name, format) {
      const ast = markdown.parse(source); const o = { title: name };
      return D.ensure(['docgen'], async () => {
        if (format === 'html') return new Blob([D.require('docgen/builders').toHtml(ast, o)], { type: 'text/html' });
        const office = D.require('docgen/builders-office');
        return format === 'pdf' ? office.toPdf(ast, o) : office.toDocx(ast, o);
      });
    }
    /** @param {any} d build @param {string} format docx, pdf or html @returns {Promise<Blob>} */
    const toBlob = (d, format) => write(text(d), title(d), format);
    return { FORMATS, num, table, write, title, text, toBlob };
  });
})();
