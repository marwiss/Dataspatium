// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The building's logbook as a document for the owner (P-1093; analysis/logbook `build`): the building, what is missing, the products,
 * the materials, the hazardous substances, reuse, the documents and the control plan. A long list ends with how many more there are
 * and where they stand: whole, they are tables in the linked container. Markdown first, then Word, PDF or HTML with the app's
 * builders, which escape everything.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('docgen/logbook-report', ['docgen/markdown', 'analysis/logbook', 'ui/i18n', 'data/country', 'analysis/logbook-parts'], (markdown, logbook, i18n, country, logParts) => {
    const t = i18n.t; const lit = markdown.literal;
    const FORMATS = ['docx', 'pdf', 'html'];
    const MOST = 300;
    const cell = (v) => lit(String(v === null || v === undefined || v === '' ? '–' : v).replace(/\r?\n/g, ' '));
    const num = (v, d = 1) => (typeof v === 'number' && Number.isFinite(v) ? i18n.formatNumber(v, { maximumFractionDigits: d }) : '–');
    const title = (L) => t('logbook.doc.title', { name: L.name });

    /** @param {any} L analysis/logbook build @returns {string} */
    function text(L) {
      const head = (names) => names.map((x) => t('logbook.col.' + x));
      /** A table with its first rows; the columns from `from` on are numbers. */
      const table = (names, rows, from = names.length) => {
        const out = [`| ${names.map(cell).join(' | ')} |`, `| ${names.map((_, i) => (i >= from ? '---:' : '---')).join(' | ')} |`].concat(rows.slice(0, MOST).map((r) => `| ${r.map(cell).join(' | ')} |`));
        return rows.length > MOST ? out.concat(['', lit(t('logbook.doc.more', { n: i18n.formatNumber(rows.length - MOST) }))]) : out;
      };
      const S = (k) => ['', `## ${lit(t('logbook.section.' + k))}`, ''];
      /** The sections of the logbook's parts (analysis/logbook-parts). @param {string|null} id one part's, or null for those of all but the place */
      const sections = (id) => logParts.say((L.parts || []).filter((x) => (id ? x.id === id : x.id !== 'place')), 'text').flatMap((x) => ['', `## ${lit(x.title)}`, '', ...(x.lead ? [lit(x.lead), ''] : []), ...(x.rows.length ? table(x.head, x.rows) : [])]);
      const none = t('logbook.none'); const places = (xs) => (xs.length > 4 ? xs.slice(0, 4).join(', ') + ` +${xs.length - 4}` : xs.join(', '));
      const out = [`# ${lit(title(L))}`, '', lit(t('logbook.doc.made', { date: L.date })), '', lit(t('logbook.doc.what')), ...S('building'),
        ...table(head(['fact', 'value']), [['project', L.facts.project], ['building', L.facts.buildings.join('; ')], ['property', L.facts.property], ['address', L.facts.address], ['area', typeof L.area === 'number' ? `${num(L.area)} m²` : '']].map(([k, v]) => [t('logbook.fact.' + k), v || none])
          // Which model the logbook was made of; its own name and day stand above.
          .concat(logbook.aboutOf(L).slice(2).map(([k, v]) => [k, v || none]))), ...sections('place'),
        // What is not there comes before the lists, so that nobody takes them for whole.
        ...S('missing'), ...(L.missing.length ? [lit(t('logbook.doc.missing')), '', ...L.missing.map((m) => `- ${lit(logbook.words(m))}`)] : [lit(t('logbook.doc.nomissing'))]), ...(L.changes ? [...S('changes'), lit(t('logbook.doc.changes', { date: L.changes.date || t('logbook.unsaid'), name: L.changes.name })), '', lit(logbook.elementWords(L.changes)), '',
          ...(L.changes.rows.length ? table(head(['kind', 'change', 'name', 'before', 'now']), L.changes.rows.map((r) => [t('logbook.changes.type.' + r.type), t('logbook.changes.' + r.change), r.name, r.before, r.now])) : [lit(t('logbook.doc.nochanges'))])] : []), ...S('products')];
      if (L.products.length) {
        out.push(lit(t('logbook.doc.products')), '', ...table(head(['product', 'maker', 'code', 'count', 'volume', 'mass', 'place', 'entered', 'installed']), L.products.map((p) => [p.name ? `${p.name} (${p.cls})` : `${t('logbook.untyped')} (${p.cls})`, [p.maker, p.model].filter(Boolean).join(', '), p.gtin || p.article, num(p.count, 0), num(p.volume, 2), p.noMass ? '–' : num(p.mass), places(p.storeys), p.entered + (p.written ? '' : ' *'), logbook.installedOf(p) || t('logbook.unsaid')])), ...(L.products.some((p) => !p.written) ? ['', lit('* ' + t('logbook.doc.unwritten'))] : []));
      } else out.push(lit(none));
      out.push(...S('materials'), ...(L.materials.length ? table(head(['material', 'count', 'volume', 'area', 'mass']), L.materials.map((m) => [m.name, num(m.count, 0), num(m.volume, 2), num(m.area), m.noMass ? '–' : num(m.mass)]), 1) : [lit(none)]), ...S('hazards'));
      // A model that says nothing is no proof of a building without them.
      out.push(lit(t(L.hazards.length ? 'logbook.doc.hazards' : 'logbook.doc.nohazards')), '');
      if (L.hazards.length) out.push(...table(head(['name', 'place', 'what', 'value', 'from']), L.hazards.map((h) => [`${h.name || t('logbook.untyped')} (${h.cls})`, h.storey, h.what, h.value, h.from])));
      const again = L.products.filter((p) => p.name && (p.reuse.length || p.life.length || p.maker || p.gtin || p.article));
      out.push(...S('reuse'), lit(t('logbook.doc.reuse')), '', ...(again.length ? table(head(['product', 'count', 'reuse', 'life', 'hazardous']), again.map((p) => [`${p.name} (${p.cls})`, num(p.count, 0), p.reuse.join('; ') || t('logbook.unsaid'), p.life.length ? p.life.map((y) => num(y)).join('; ') : t('logbook.unsaid'), p.hazards ? num(p.hazards, 0) : t('logbook.unsaid')])) : [lit(t('logbook.doc.noreuse'))]), ...S('documents'));
      out.push(...(L.documents.length ? table(head(['name', 'kind', 'number', 'link', 'from', 'about']), L.documents.map((d) => [d.name, logbook.kindWords(d), d.number, d.link, t('logbook.from.' + d.from), d.about])) : [lit(none)]));
      if (L.controls) out.push(...S('control'), ...(L.controls.length ? table(head(['point', 'requirement', 'status', 'date', 'who', 'value', 'files']), L.controls.map((c) => [c.title, c.requirement, t('controlplan.status.' + c.status), c.date, c.who, c.value, num(c.files, 0)]), 6) : [lit(none)]));
      out.push(...sections(null), ...S('basis'), lit(country.is('SE') ? t('logbook.doc.basis') : t('logbook.doc.basis.plain', { country: t('country.' + country.current()) })), '');
      return out.join('\n');
    }
    /** @param {any} L build @param {string} format docx, pdf or html @returns {Promise<Blob>} */
    async function toBlob(L, format) {
      const ast = markdown.parse(text(L)); const o = { title: title(L) };
      return D.ensure(['docgen'], async () => {
        if (format === 'html') return new Blob([D.require('docgen/builders').toHtml(ast, o)], { type: 'text/html' });
        const office = D.require('docgen/builders-office');
        return format === 'pdf' ? office.toPdf(ast, o) : office.toDocx(ast, o);
      });
    }
    return { FORMATS, title, text, toBlob };
  });
})();
