// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The basis for the climate impact of the building's whole life as a document (P-1172; analysis/climate-life `build` and `table`): the
 * figures per module and per group, what is missing beside them, how it is counted, and every value the person or the model has given
 * with its source. It is named a basis and no declaration, on its first page too. Markdown first, then as docgen/climate-report writes it.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('docgen/climate-life-report', ['docgen/markdown', 'docgen/climate-report', 'analysis/climate-life', 'analysis/climate-declaration', 'ui/i18n'], (markdown, report, life, declaration, i18n) => {
    const t = i18n.t; const lit = markdown.literal; const { num, table } = report;
    const title = (o) => t('climate.life.report.title', { name: o.name });
    /** The parts whose lines come as they stand in the dataset: the country's limits, the materials' values, the model's, the energy and the person's own. */
    const PARTS = ['limit', 'data', 'model', 'energy', 'own'];

    /**
     * @param {{name: string, d: any, db: any, entries: Record<string, any>, materials: Array<{key: string, label: string}>, left?: string[]}} o `d` climate-life's build @returns {string}
     */
    function text(o) {
      const { d } = o; const S = (k) => `## ${lit(t('climate.life.section.' + k))}`; const lack = (whole) => (whole ? '' : t('climate.life.notwhole'));
      const state = (m) => (m.status === 'part' && m.rows < m.of ? `${t('climate.life.status.part')}, ${t('climate.life.of', { n: i18n.formatNumber(m.rows), of: i18n.formatNumber(m.of) })}` : t('climate.life.status.' + m.status));
      const line = (m) => [life.nameOf(m.id), num(m.value), num(m.perArea, 2), state(m), m.status === 'missing' ? '' : life.basisOf(m)];
      const modules = (list) => list.map(line); const beside = d.modules.filter((m) => m.group[0] === 'D');
      const head = ['module', 'total', 'area', 'state', 'basis'].map((k) => t('climate.life.col.' + k));
      const out = [`# ${lit(title(o))}`, '', lit(t('climate.life.about')), '',
        table([t('climate.dcol.uppgift'), t('climate.dcol.text')], [[t('climate.life.report.model'), o.name], [t('climate.area'), d.area ? `${num(d.area)} m²` : t('climate.life.open.area')], [t('climate.life.report.time'), `${life.YEARS} ${t('climate.life.years')}`],
          [t('climate.life.count'), t('climate.life.count.' + d.count)], [t('climate.life.report.date'), i18n.formatDate()]]), '',
        S('modules'), '', lit(t('climate.life.modules.help')), '',
        table(head, modules(d.modules.filter((m) => !beside.includes(m))).concat([[t('climate.life.sum'), num(d.total.value), num(d.total.perArea, 2), '', lack(d.total.whole)]])), '',
        S('beside'), '', table(head, modules(beside)), '',
        S('groups'), '', table([t('climate.life.col.group'), t('climate.life.col.area'), t('climate.life.col.state')], d.groups.map((g) => [g.group, num(g.perArea, 2), g.whole ? t('climate.life.status.whole') : lack(false)])), '',
        ...(o.left && o.left.length ? [`## ${lit(t('standing.section'))}`, '', o.left.map((x) => `- ${lit(x)}`).join('\n'), ''] : []),
        S('open'), '', life.open(d).map((p) => `- ${lit(p.text)}`).join('\n'), '',
        `## ${lit(t('climate.life.report.method'))}`, '', lit(t('climate.life.report.b4')), '', lit(t('climate.life.report.d1')), ''];
      const rows = life.table(d, o.db, o.entries, o.materials).rows;
      for (const k of PARTS) {
        const name = t('climate.life.section.' + k); const mine = rows.filter((r) => r[0] === name); if (!mine.length) continue;
        out.push(S(k), '', table([t('climate.dcol.uppgift'), t('climate.life.amount'), t('climate.dcol.enhet'), t('climate.life.source')], mine.map((r) => [r[1], num(r[2], 4), r[3], r[4]])), '');
      }
      out.push(S('source'), '', lit(declaration.sourceOf({ db: o.db })), '', lit(t('climate.life.report.law')), '');
      return out.join('\n');
    }
    /** @param {any} o text's @param {string} format docx, pdf or html @returns {Promise<Blob>} */
    const toBlob = (o, format) => report.write(text(o), title(o), format);
    return { title, text, toBlob };
  });
})();
