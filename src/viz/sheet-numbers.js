// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The sheets of a model's drawings built with the numbers of all of them (P-1751): a drawing whose texts need more than its own sheet goes
 * on to sheets that are numbered after the drawings' own, so that a mark to a drawing's sheet still names it, and the title blocks'
 * total counts them. When only some of the drawings are made the others' further sheets are not known: a further sheet is then named
 * by the sheet it goes on from.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/sheet-numbers', ['viz/plan-sheet', 'ui/i18n', 'platform/turns'], (planSheet, i18n, turns) => {
    const t = (k, p) => i18n.t(k, p);
    /** How many sheets the texts of a drawing need besides its own; a drawing without a number has none of its own. @param {any} o viz/plan-sheet.build's options */
    const more = (o) => (Array.isArray(o.sheet) ? planSheet.build(o, true).pages.length - 1 : 0);
    /**
     * @param {{sheets: any[], whole?: boolean}} got viz/model-sheets.sheetsOf's
     * @param {{apart?: boolean}} [options] apart keeps the further sheets with their drawing, for a file per drawing; else they lie last, as they are numbered
     * @returns {Promise<any[]>} viz/plan-sheet.build's, one for each sheet, and last those of the further sheets
     */
    async function build(got, options = {}) {
      const pace = turns.pace(); const each = async (list, fn) => { const made = []; for (const x of list) { if (pace.due()) await pace.rest(); made.push(await fn(x)); } return made; };
      const sheets = await each(got.sheets, (o) => ({ o, more: more(o) }));
      const extra = sheets.reduce((sum, s) => sum + s.more, 0);
      if (!extra) return each(sheets, (s) => planSheet.buildAsync(s.o));
      const own = sheets[0].o.sheet[1]; let next = own;
      const last = [];
      const out = await each(sheets, async ({ o, more }) => {
        const [n, of] = o.sheet; const from = next; next += more;
        const page = got.whole ? (k) => t('drawing.page', { n: k ? from + k : n, of: own + extra })
          : (k) => (k ? t('drawing.page.more', { n, of, k }) : t('drawing.page', { n, of }));
        const goesOn = got.whole ? t('drawing.page.next', { n: from + 1 }) : '';
        const built = await planSheet.buildAsync(Object.assign({}, o, { site: Object.assign({}, o.site, { page, goesOn }) }));
        if (!got.whole || options.apart || !more) return built;
        last.push(Object.assign({}, built, { pages: built.pages.slice(1) }));
        return Object.assign({}, built, { pages: built.pages.slice(0, 1) });
      });
      return out.concat(last);
    }
    return { build, more };
  });
})();
