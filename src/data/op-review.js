// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The end of an older comprehensive plan's digitising (P-1131): the description of how it was done, written from what the app knows of
 * it for the person to change, and the review, where a person looks at each area against the original and says that it is right or
 * marks it as unsure with the reason. An area changed after its review has to be looked at again. The review is kept in the plan's working
 * notes (data/plan-work `found`), never in a file.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/op-review', ['data/op-digitise', 'data/op-text', 'data/plan-exchange'], (op, text, exchange) => {
    const t = (key, params) => D.t(key, params);
    const KEY = 'op-review';
    const str = (v) => (v === null || v === undefined ? '' : String(v)).trim();
    /** What a review is about: the area's shape, what it is and its old heading. @param {any} r */
    const printOf = (r) => exchange.print([r.geometri, r.tema, r.innehallstyp, r.precisering, text.headingOf(r)].map(str).join('|'));
    /** The areas to review: the plan's content with a shape. @param {any[]} rows */
    const areasOf = (rows) => (rows || []).filter((r) => r.geometri && text.isContent(r));
    /** What has been said of an area: nothing once it is another. @param {any} notes @param {any} r @returns {{state: ''|'ok'|'unsure', why: string}} */
    function said(notes, r) { const a = text.noteOf(notes, KEY).areas.find((x) => x.id === str(r.objektid)); return a && a.print === printOf(r) ? { state: a.state, why: str(a.why) } : { state: '', why: '' }; }
    /** @param {string} id the plan @param {any[]} rows the areas @param {''|'ok'|'unsure'} state @param {string} [why] */
    function say(id, rows, state, why = '') { const ids = new Set(rows.map((r) => str(r.objektid))); return text.put(id, KEY, (n) => { n.areas = n.areas.filter((a) => !ids.has(a.id)).concat(state ? rows.map((r) => ({ id: str(r.objektid), print: printOf(r), state, why: state === 'unsure' ? why : '' })) : []); }); }
    /** Whether an area came from the colours of a map. @param {any} notes */
    const byColour = (notes) => { const ids = new Set(op.entries(notes).flatMap((e) => e.areas).flatMap((a) => a.as || [])); return (r) => ids.has(str(r.objektid)); };
    /** Old headings left without a type of today. @param {any} notes @returns {string[]} */
    const openHeadings = (notes) => Array.from(new Set(op.entries(notes).flatMap((e) => e.legend.filter((r) => r.open).map((r) => r.heading || t('opdigi.noheading')))));
    /** @param {any} notes @param {any[]} rows @returns {{all: number, ok: number, unsure: any[], left: any[], proposals: number, open: string[], vague: number, bare: number}} */
    function summary(notes, rows) {
      const areas = areasOf(rows); const ids = new Set((rows || []).map((r) => str(r.objektid))); const by = (x) => areas.filter((r) => said(notes, r).state === x);
      return { all: areas.length, ok: by('ok').length, unsure: by('unsure'), left: by(''), proposals: op.entries(notes).flatMap((e) => e.areas).filter((a) => !op.stateOf(a, ids)).length, open: openHeadings(notes), vague: areas.filter((r) => !(Number(text.factsOf(r).lagesosakerhet) > 0)).length, bare: areas.filter((r) => !text.headingOf(r)).length };
    }
    /**
     * How the plan was digitised, in the app's words: the maps and how sure they lie, how the areas were found, and what was left out.
     * @param {any} notes @param {any[]} rows @param {(id: string) => string} nameOf a map's name
     */
    function describe(notes, rows, nameOf) {
      const { formatNumber, formatDate } = D.require('ui/i18n'); const maps = op.entries(notes); const areas = areasOf(rows); const colour = areas.filter(byColour(notes)).length; const out = [t('opdesc.start', { day: formatDate() })];
      for (const e of maps) { const m = op.uncertaintyOf(notes, e); out.push(m ? t('opdesc.map', { name: nameOf(e.raster) || e.file, m: formatNumber(m, { maximumFractionDigits: 1 }) }) : t('opdesc.map.vague', { name: nameOf(e.raster) || e.file })); }
      if (colour) out.push(t('opdesc.colour', { n: colour })); if (areas.length > colour) out.push(t('opdesc.hand', { n: areas.length - colour }));
      if (areas.length) out.push(t('opdesc.types')); const open = openHeadings(notes); if (open.length) out.push(t('opdesc.open', { names: open.join(', ') }));
      const skipped = Array.from(new Set(maps.flatMap((e) => e.legend.filter((r) => r.skip && !r.open && r.heading).map((r) => r.heading)))); if (skipped.length) out.push(t('opdesc.skipped', { names: skipped.join(', ') }));
      const small = maps.reduce((n, e) => n + e.areas.filter((a) => a.swept && a.out).length, 0); if (small) out.push(t('opdesc.small', { n: small }));
      out.push(t('opdesc.original')); return out.join(' ');
    }
    return { printOf, areasOf, said, say, byColour, openHeadings, summary, describe };
  });
})();
