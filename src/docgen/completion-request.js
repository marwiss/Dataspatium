// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A draft of the building committee's order to complete an application for a permit (föreläggande om komplettering), under 9 kap.
 * 91 § PBL in the wording of Lag (2025:974), in force since 1 December 2025: what is missing, the last day to send it in, and that the
 * application may be dismissed or decided as it stands if the order is not followed. What an application is to hold comes from
 * 86 § (Lag 2026:712), of which only what everyone must send in can be asked for: the certificate for a trial without the design
 * requirements (6) and the documents for a start notice at the same time (8) are the applicant's own choice and are not in the list.
 * The time for the committee's decision counts from the day the application is complete when the order was made within three weeks
 * (99 § first paragraph 4) of the day the application came in, or of the later day the applicant on their own initiative sent more or
 * changed it (points 1 and 2). A last day on a Saturday, Sunday or other holiday moves to the next weekday (lagen 1930:173, 2 §). The app writes a draft; the committee decides and sends it.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('docgen/completion-request', ['docgen/markdown', 'ui/i18n', 'data/permit-time', 'data/rule-dates'], (markdown, i18n, time, dates) => {
    const t = i18n.t;
    const lit = markdown.literal;
    /** What an application is to hold, by the points of 9 kap. 86 § and 88 §. */
    const PARTS = ['property', 'developer', 'assessor', 'certifier', 'start', 'drawings', 'shelter', 'environment'];
    /** What an application for a preliminary decision is to hold from 2027-03-01, by 87 § (Lag 2026:2154) and 88 §. */
    const ADVANCE = ['property', 'developer', 'drawings', 'environment'];
    const { isDay, lastOfThree } = time;
    /** Which sections an application is held to on a day; a preliminary decision has its own (87 §) from 2027-03-01. @param {string} [day] */
    const own = (day) => dates.editions('application', isDay(day) ? String(day) : dates.today()).open[0] === 'sfs2026-2154';
    /**
     * The points that can be missing: all of 86 and 88 §§ for a permit; for a preliminary decision not the decision on a shelter, which
     * only an application for a building permit is to hold (86 § second paragraph), and from 2027-03-01 only those of 87 and 88 §§. No
     * transitional provision, so the day of the order decides. @param {string} [kind] 'permit'|'notice' @param {string} [day] YYYY-MM-DD
     */
    const partsOf = (kind, day) => (kind !== 'notice' ? PARTS : own(day) ? ADVANCE : PARTS.filter((x) => x !== 'shelter'));
    /** The lines of a text, each without what makes it a list. @param {any} text @returns {string[]} */
    const linesOf = (text) => String(text || '').split(/\r?\n/).map((x) => x.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, '').trim()).filter(Boolean);

    /**
     * What stops the draft: `items` when nothing is said to be missing, `last` when the last day is not one after the letter's.
     * @param {any} f the fields of `text` @returns {string[]}
     */
    function lacks(f) {
      const out = [];
      if (!(f.parts || []).some((x) => partsOf(f.kind, f.date).includes(x)) && !linesOf(f.more).length) out.push('items');
      if (!isDay(f.last) || (isDay(f.date) && f.last <= f.date)) out.push('last');
      return out;
    }
    /**
     * The draft as Markdown; every value of the person's is literal text.
     * @param {{kind?: string, parts?: string[], more?: string, last: string, date?: string, received?: string, changed?: string, applicant?: string, property?: string, caseNumber?: string, authority?: string, contact?: string, model?: string}} f
     */
    function text(f) {
      const facts = [['authority', f.authority], ['case', f.caseNumber], ['applicant', f.applicant], ['property', f.property], ['kind', f.kind === 'notice' ? t('completion.kind.notice') : ''], ['received', f.received], ['changed', f.changed], ['date', f.date], ['model', f.model]].filter(([, v]) => String(v || '').trim());
      const items = partsOf(f.kind, f.date).filter((x) => (f.parts || []).includes(x)).map((x) => t('completion.part.' + x)).concat(linesOf(f.more).map(lit));
      const three = lastOfThree(f.received || '', f.changed);
      const time = three && isDay(f.date) ? t(/** @type {string} */ (f.date) <= three ? 'completion.time.within' : 'completion.time.after') : '';
      return [`# ${t('completion.heading')}`, `*${t('completion.draft')}*`, facts.map(([k, v]) => `- ${t('completion.fact.' + k)}: ${lit(v)}`).join('\n'),
        `## ${t('completion.missing')}`, t('completion.order', { last: f.last }), items.map((x, i) => `${i + 1}. ${x}`).join('\n'),
        `## ${t('completion.follow')}`, t('completion.consequence'), time, `## ${t('completion.how')}`, t('completion.how.text'), f.contact ? `${t('completion.fact.contact')}: ${lit(f.contact)}` : '',
        `${t('completion.sign')}`].filter(Boolean).join('\n\n') + '\n';
    }
    /** @param {any} f @param {'docx'|'pdf'} format @returns {Promise<Blob>} */
    async function toBlob(f, format) {
      const wrong = lacks(f);
      if (wrong.length) throw new Error(t('completion.err.' + wrong[0]));
      const ast = markdown.parse(text(f));
      const office = await D.ensure(['docgen'], () => D.require('docgen/builders-office'));
      return format === 'pdf' ? office.toPdf(ast, { title: t('completion.heading') }) : office.toDocx(ast, { title: t('completion.heading') });
    }
    return { PARTS, partsOf, own, lastOfThree, linesOf, lacks, text, toBlob };
  });
})();
