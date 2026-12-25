// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What the check of a base map found (data/base-map-check), taken along (P-1136): each finding in words, a report in Word with what the
 * map was tried against and the objects to look at, and the findings to see to as BCF issues for whoever made the map. An issue's guid
 * comes from the map and the finding, so the same finding of the same map is not made twice on a server. ui/kinds/base-map-card takes
 * the person through the review before an issue leaves.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('docgen/base-map-report', ['data/base-map-check', 'data/bcf-xml', 'analysis/defect-issues', 'docgen/markdown', 'ui/i18n'], (checker, bcfXml, defectIssues, markdown, i18n) => {
    const { t } = i18n;
    /** The objects named in an issue, and under a finding of the report. */
    const LINES = 10; const NAMED = 50;
    const metres = (/** @type {number|undefined|null} */ v) => (v === undefined || v === null ? '' : i18n.formatNumber(v, { maximumFractionDigits: 3 }));
    /** A finding in words. @param {any} f */
    const say = (f) => t('basemapcheck.f.' + f.key, Object.assign({}, f.params, { limit: metres(f.params.limit), low: i18n.formatNumber(f.params.low || 0, { maximumFractionDigits: 3 }), high: i18n.formatNumber(f.params.high || 0, { maximumFractionDigits: 3 }), worst: metres(f.params.worst), all: i18n.formatNumber(f.params.all || 0), told: i18n.formatNumber(f.params.told || 0),
      dates: (f.params.dates || []).slice(0, 5).map((/** @type {any} */ x) => `${x.day} (${i18n.formatNumber(x.n)})`).join(', ') + ((f.params.dates || []).length > 5 ? ' …' : ''), theme: f.params.theme ? t('basemapcheck.theme.' + f.params.theme) : '' }));
    /** How many of each layer's objects a finding has, the most first, `most` of them named; '' for a map of one layer. @param {any} f @param {any} map @param {number} [most] */
    const layersOf = (f, map, most = 3) => (!f.count || map.layers.length < 2 ? '' : f.layers.slice(0, most).map((/** @type {any} */ x) => t('basemapcheck.layer', { layer: x.title, n: i18n.formatNumber(x.n), all: i18n.formatNumber(x.all) })).join(' · ') + (f.layers.length > most ? ' · ' + t('basemapcheck.layer.more', { n: f.layers.length - most }) : ''));
    /** The findings to see to, each with its section. @param {any[]} found */
    const toSee = (found) => found.flatMap((sec) => sec.findings.filter((/** @type {any} */ f) => f.status === 'fail' || f.status === 'warn').map((/** @type {any} */ f) => ({ section: sec.id, f })));

    /**
     * The report as Markdown. @param {{name: string, map: any, settings: any, found: any[]}} o @returns {string}
     */
    function markdownOf(o) {
      const lit = markdown.literal; const cell = (/** @type {any} */ v) => lit(String(v).replace(/\r?\n/g, ' ')); const n = toSee(o.found).length; const s = o.settings; const attr = (/** @type {string} */ k) => s[k] || t('basemapcheck.attr.none');
      const table = (/** @type {string[]} */ head, /** @type {any[][]} */ rows) => [`| ${head.map(cell).join(' | ')} |`, `| ${head.map(() => '---').join(' | ')} |`].concat(rows.map((r) => `| ${r.map(cell).join(' | ')} |`)).join('\n');
      const facts = [[t('basemapcheck.report.objects'), t('basemapcheck.report.objects.n', { n: i18n.formatNumber(o.map.objects.length), layers: i18n.formatNumber(o.map.layers.length) })], [t('basemapcheck.height'), s.height.startsWith('RH') ? s.height : t('basemapcheck.height.' + (s.height || 'unknown'))]]
        .concat(o.map.drawing ? [] : [[t('basemapcheck.attr.uncertainty'), attr('uncertainty') + (s.uncertainty ? ` (${s.unit || t('basemapcheck.unit.unknown')})` : '')], [t('basemapcheck.limit.general'), metres(s.general)], [t('basemapcheck.limit.special'), metres(s.special)], [t('basemapcheck.important'), [...s.important, s.flag].filter(Boolean).join(', ') || '–'],
          [t('basemapcheck.attr.heightUncertainty'), attr('heightUncertainty')], [t('basemapcheck.limit.highest'), s.highest ? metres(s.highest) : t('basemapcheck.limit.none')], [t('basemapcheck.attr.method'), attr('method')], [t('basemapcheck.attr.date'), attr('date')]]);
      const out = [`# ${lit(t('basemapcheck.report.heading', { name: o.name }))}`, '', lit(t('basemapcheck.report.made', { date: i18n.formatDateTime(new Date()) })), '', lit(t('basemapcheck.done', { name: o.name, n })), '', table([t('basemapcheck.report.tried'), t('basemapcheck.report.value')], facts), ''];
      for (const sec of o.found) {
        out.push(`## ${lit(t('basemapcheck.section.' + sec.id))}`, '', table([t('modelquality.state'), t('modelquality.result')], sec.findings.map((/** @type {any} */ f) => [t('kindcheck.status.' + f.status), say(f)])), '');
        for (const f of sec.findings.filter((/** @type {any} */ x) => x.count && x.status !== 'ok')) {
          out.push(lit(t('basemapcheck.report.look', { what: say(f) })), '');
          if (o.map.layers.length > 1) out.push(table([t('model.col.lager'), t('basemapcheck.report.look.n'), t('basemapcheck.report.look.all')], f.layers.map((/** @type {any} */ x) => [x.title, i18n.formatNumber(x.n), i18n.formatNumber(x.all)])), '');
          out.push(f.objects.slice(0, NAMED).map((/** @type {any} */ x) => `- ${lit(x.label)}`).join('\n'), f.count > NAMED ? '\n' + lit(t('plan.select.more', { n: f.count - NAMED })) : '', '');
        }
      }
      return out.concat(lit(t('basemapcheck.report.source', { source: checker.SOURCE }))).join('\n');
    }
    /** The report in Word. @param {Parameters<typeof markdownOf>[0]} o @returns {Promise<Blob>} */
    const toDocx = (o) => D.require('docgen/builders-office').toDocx(markdown.parse(markdownOf(o)), { title: t('basemapcheck.report.heading', { name: o.name }) });

    /**
     * Findings as issues in analysis/clash's form (issuesFile, sendIssues). @param {any} ds the map's record @param {Array<{section: string, f: any}>} list of `toSee` @param {any} map the map as read
     * @returns {Promise<Array<{title: string, description: string, guids: {topic: string, viewpoint: string}, viewpoint: null}>>}
     */
    async function issuesOf(ds, list, map) {
      const scope = defectIssues.scopeOf(ds); const out = [];
      for (const { section, f } of list) {
        const lines = f.objects.slice(0, LINES).map((/** @type {any} */ x) => '- ' + x.label); if (f.count > lines.length && lines.length) lines.push(t('plan.select.more', { n: f.count - lines.length }));
        const topic = await bcfXml.guidOf(scope, ['basemap', f.key, f.params.name || ''].join('/'));
        out.push({ title: t('basemapcheck.issue.title', { section: t('basemapcheck.section.' + section), name: ds.name }).slice(0, 255), description: [say(f), layersOf(f, map, 10), lines.join('\n'), t('basemapcheck.report.source', { source: checker.SOURCE })].filter(Boolean).join('\n\n'),
          guids: { topic, viewpoint: await bcfXml.guidOf(topic, 'viewpoint') }, viewpoint: null });
      }
      return out;
    }
    return { say, layersOf, toSee, markdownOf, toDocx, issuesOf };
  });
})();
