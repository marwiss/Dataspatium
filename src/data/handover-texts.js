// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The free texts and the names of people in the documents made for a handover, Modellbeskrivning, Kravdokument and Materialpass (P-1142, P-2443), before the
 * documents leave the app: what stands in a document's context (docgen/model-description, docgen/requirements-doc), and the context
 * with a choice applied. docgen/generate puts every such document through `apply`, wherever it is made from: with the person's choices
 * when there are any (ui/share/review.handover), else with the safe default, since a flow, a command or a preview cannot ask: contact
 * data and identity numbers masked, and the people the model's file or the delivery plan names left out. A plain name in a running
 * text is not recognised by itself; the review says so and takes the names the person writes. The words of the template go the same way,
 * since a copy of one can hold anybody's name and address (P-1202).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/handover-texts', ['data/share-scan', 'data/party-names', 'docgen/markdown', 'ui/i18n'], (shareScan, partyNames, markdown, i18n) => {
    /** The keys whose values are the app's own: identities (a GTIN with the right check digit), pictures' marks, the app's name. */
    const AS_IS = new Set(['guid', 'gtin', 'bild', 'app']);
    /** @param {any} v a literal of docgen/markdown @returns {string} the text it stands for */
    const rawOf = (v) => String(v).replace(/\\([\\`*_[\]|#+\-.>)])/g, '$1');

    /** Who a document may name: the people, those that can be a company as well, and the other parties (a role or an organisation). @param {string} kind the template's context @param {string} id @returns {Promise<{people: string[], unsure: string[], parties: string[]}>} */
    async function namesOf(kind, id) {
      if (kind === 'requirements-doc') {
        const parties = await (await D.ensure(['docgen'], () => D.require('docgen/requirements-doc'))).partiesOf(id); const { people, unsure } = partyNames.split(parties); const named = people.concat(unsure);
        return { people, unsure, parties: parties.filter((p) => shareScan.withoutNames(p, named, '') === p) };
      }
      const found = await shareScan.peopleOf(id);
      return { unsure: [], people: found ? Array.from(new Set(found.persons.map((p) => String(p.label || '').trim()).filter((x) => x.length > 2))) : [], parties: [] };
    }

    /** Every text of a context once, as plain text. @param {any} context @returns {string[]} */
    function textsOf(context) { const had = new Set(); walk(context, (s) => { had.add(s); return s; }); return Array.from(had); }
    /** The context with each text as `visit` gives it, literal again; what is not text stays. @param {any} context @param {(s: string) => string} visit */
    function walk(context, visit) {
      const step = (v) => {
        if (typeof v === 'string') { if (!v) return v; const raw = rawOf(v); const next = visit(raw); return next === raw ? v : markdown.literal(next); }
        if (Array.isArray(v)) return v.map(step);
        return v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, AS_IS.has(k) || k.startsWith('_') ? x : step(x)])) : v;
      };
      const out = step(context);
      // A picture's caption is a text of the document as well, and it is no Markdown.
      if (Array.isArray(context._images)) out._images = context._images.map((x) => (x && x.caption ? Object.assign({}, x, { caption: visit(String(x.caption)) }) : x));
      // The tables for a workbook are plain text; a column's `keep` tells the values that are identities and no words.
      if (Array.isArray(context._tables)) out._tables = context._tables.map((x) => Object.assign({}, x, { rows: x.rows.map((r) => r.map((v, i) => (typeof v === 'string' && v && !(x.columns[i].keep && x.columns[i].keep(v)) ? visit(v) : v))) }));
      return out;
    }

    /**
     * A function that cleans texts by the person's choices, or by the safe default without any.
     * @param {string} kind @param {string} id @param {{texts: string, names: string[]}|null} [chosen] texts: mask or keep; names: taken out
     * @returns {Promise<(list: string[]) => Promise<string[]>>}
     */
    async function cleanerOf(kind, id, chosen) {
      const found = chosen ? null : await namesOf(kind, id); const names = found ? found.people.concat(found.unsure) : chosen.names; const mask = !chosen || chosen.texts !== 'keep'; const instead = i18n.t('review.issue.someone');
      return async (list) => {
        const out = list.map((x) => shareScan.withoutNames(String(x), names, instead));
        if (mask) for (const k of await shareScan.personalTexts(Object.fromEntries(out.map((x, i) => [String(i), x])))) out[Number(k)] = await shareScan.maskText(out[Number(k)]);
        return out;
      };
    }
    /** @param {any} context @param {(list: string[]) => Promise<string[]>} clean cleanerOf's @returns {Promise<{context: any, changed: number}>} changed: how many texts became others */
    async function apply(context, clean) {
      const list = textsOf(context); const got = await clean(list); const map = new Map(list.map((x, i) => [x, got[i]]));
      return { context: walk(context, (s) => /** @type {string} */ (map.get(s))), changed: list.filter((x, i) => got[i] !== x).length };
    }
    /** The lines of a template in pieces, its tags by themselves (every other piece), and an address without Markdown's own strokes. @param {string} body @returns {string[]} */
    const pieces = (body) => String(body || '').split(/(\{\{[\s\S]*?\}\}|\n)/).map((x, i) => (i % 2 ? x : x.replace(/\S*@\S*/g, rawOf)));
    /** The words of a template through the same cleaning; its tags stay. @param {string} body @param {(list: string[]) => Promise<string[]>} clean @returns {Promise<{body: string, changed: number}>} */
    async function applyBody(body, clean) {
      const all = pieces(body); const at = all.map((_x, i) => i).filter((i) => i % 2 === 0 && all[i].trim()); const got = await clean(at.map((i) => all[i])); let changed = 0;
      at.forEach((i, k) => { if (got[k] !== all[i]) { all[i] = String(got[k]).split('[***]').join(markdown.literal('[***]')); changed += 1; } });
      return changed ? { body: all.join(''), changed } : { body, changed };
    }
    /**
     * What a document would bring, for the review: how many texts hold contact data or an identity number, and the people and other
     * parties that stand in it, in the template's own words too. @param {string} kind @param {string} id @param {any} [options] the context's own @param {string} [body] the template's text
     */
    async function scan(kind, id, options = {}, body = '') {
      const list = textsOf(await (await D.ensure(['docgen'], () => D.require('docgen/' + kind))).context(id, options)).concat(pieces(body).filter((x, i) => i % 2 === 0 && x.trim())); const names = await namesOf(kind, id);
      const there = (x) => list.some((s) => shareScan.withoutNames(s, [x], '') !== s);
      const hits = await shareScan.personalTexts(Object.fromEntries(list.map((x, i) => [String(i), x])));
      return { texts: hits.length, guess: hits.guess, people: names.people.filter(there), unsure: names.unsure.filter(there), parties: names.parties.filter(there) };
    }
    return { namesOf, textsOf, cleanerOf, apply, applyBody, scan };
  });
})();
