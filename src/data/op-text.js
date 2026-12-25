// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The text of an older comprehensive plan (P-1130): a document of the workspace (io/importers/documents) divided at its headings into
 * sections of the plan, each with the page it was on, and the links from a section to areas as proposals, each with the piece of text it
 * rests on: the section's heading is the areas' own old heading, the text names an area, or the text has an old heading of several words.
 * Nothing is linked before the person approves it. The pages and what was left out are kept in the plan's working notes (data/plan-work `found`).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/op-text', ['data/datasets', 'data/plan-work', 'data/plan-edit', 'data/plan-links'], (datasets, work, planEdit, planLinks) => {
    const PAGES = 'op-text'; const LEFT = 'op-links';
    const str = (v) => (v === null || v === undefined ? '' : String(v)).trim(); const flat = (v) => str(v).replace(/\s+/g, ' ');
    const fold = planLinks.fold;
    /** The longest text a section gets, and how much of it stands beside a proposal. */
    const LONG = 60000; const QUOTE = 280;
    /** A numbered heading: "3.2 Bostäder", and a line of a table of contents: "Bostäder ........ 14" (without the dots only told for one that is numbered). */
    const NUMBERED = /^\d{1,2}(\.\d{1,2}){0,3}\.?\s+\p{Lu}[^.!?]{1,90}$/u; const DOTS = /(\.\s?){4,}\s*\d{1,3}$/;

    /**
     * A document's paragraphs divided at its headings. A heading that comes on page after page is the page's own; a line of the table of
     * contents is none, and a heading without text of its own is left out. @param {Array<{text: string, page?: any, heading?: boolean}>} paragraphs
     * @returns {Array<{rubrik: string, page: number|null, text: string}>} what stands before the first heading is left out
     */
    function divide(paragraphs) {
      const list = (paragraphs || []).map((p) => ({ text: flat(p.text), page: Number(p.page) || null, heading: !!p.heading })).filter((p) => p.text);
      const times = new Map(); for (const p of list) if (p.text.length < 120) { const k = fold(p.text.replace(/\d+$/, '')); if (!times.has(k)) times.set(k, new Set()); times.get(k).add(p.page); }
      const headed = (p) => p.text.length <= 140 && /\p{L}{2}/u.test(p.text) && !DOTS.test(p.text) && (p.heading || (NUMBERED.test(p.text) && !/\s\d{1,3}$/.test(p.text)));
      const out = []; let now = /** @type {any} */ (null);
      for (const p of list) {
        if (p.text.length < 120 && p.page && (times.get(fold(p.text.replace(/\d+$/, ''))) || new Set()).size > 3) continue;
        if (/^\d{1,3}$/.test(p.text)) continue;
        if (headed(p)) { now = { rubrik: p.text, page: p.page, text: [] }; out.push(now); } else if (now) now.text.push(p.text);
      }
      return out.map((s) => ({ rubrik: s.rubrik, page: s.page, text: s.text.join('\n').slice(0, LONG) })).filter((s) => s.text);
    }

    /** The documents of the workspace whose text can be read. @param {any[]} list the store's datasets @returns {any[]} */
    const documents = (list) => (list || []).filter((d) => d.kind === 'document');
    /** The documents within a dataset with their sections. @param {string} id @returns {Promise<Array<{name: string, sections: ReturnType<typeof divide>}>>} */
    async function read(id) {
      const names = (await datasets.columns(id)).map((c) => c.name); const at = (n) => names.indexOf(n); const by = new Map();
      if (at('text') < 0) return [];
      for (const r of await datasets.allRows(id)) { const name = str(r[at('dokument')]); if (!by.has(name)) by.set(name, []); by.get(name).push({ text: r[at('text')], page: r[at('sida')], heading: str(r[at('typ')]) === 'rubrik' }); }
      return Array.from(by, ([name, paragraphs]) => ({ name, sections: divide(paragraphs) }));
    }

    async function tables(engine) { const r = await engine.exec("select name from sqlite_master where type = 'table' and name in ('_sections', '_section_links')"); return new Set((r[0] ? r[0].values : []).map((x) => str(x[0]))); }
    /** The plan's sections with the areas each is linked to. @param {string} id @returns {Promise<Array<{avsnitt: string, dokument: string, rubrik: string, text: string, typ: string, ids: string[]}>>} */
    async function sectionsOf(id) {
      const { engine } = await datasets.ensureOpen(id); const has = await tables(engine); if (!has.has('_sections')) return [];
      const rows = async (sql) => { const r = await engine.exec(sql); return r[0] ? r[0].values : []; }; const links = new Map();
      if (has.has('_section_links')) for (const [a, d, o] of await rows('select avsnitt, dokument, objektid from _section_links')) { const k = str(d) + '\u0000' + str(a); links.set(k, (links.get(k) || []).concat(planLinks.key(o))); }
      return (await rows('select avsnitt, dokument, rubrik, text, typ from _sections order by ordning')).map((r) => ({ avsnitt: str(r[0]), dokument: str(r[1]), rubrik: str(r[2]), text: str(r[3]), typ: str(r[4]), ids: links.get(str(r[1]) + '\u0000' + str(r[0])) || [] }));
    }
    const noteOf = (notes, key) => ((notes && notes.found) || []).find((f) => f.key === key) || { key, areas: [] };
    async function put(id, key, change) { const notes = await work.read(id); const next = Object.assign({}, noteOf(notes, key)); change(next); return work.write(id, { found: notes.found.filter((f) => f.key !== key).concat([next]) }); }

    /**
     * Sections taken into the plan, in one step to undo; those of the same document with the same heading and page already there are left.
     * @param {string} id @param {string} name the document's @param {Array<{rubrik: string, page: number|null, text: string}>} list @param {string} typ the section's type, '' not said
     * @returns {Promise<number>} how many were new
     */
    async function take(id, name, list, typ) {
      const had = await sectionsOf(id); const pages = noteOf(await work.read(id), PAGES).pages || {}; const taken = had.map((s) => s.avsnitt); const steps = []; const made = {};
      const same = (s) => had.some((x) => x.dokument === name && x.rubrik === s.rubrik && (pages[x.avsnitt] || null) === (s.page || null));
      for (const s of list) { if (same(s)) continue; const avsnitt = planEdit.bookmarkName(s.rubrik, taken); taken.push(avsnitt); if (s.page) made[avsnitt] = s.page; steps.push({ op: 'plan_section_add', params: { avsnitt, dokument: name, rubrik: s.rubrik, text: s.text, typ } }); }
      if (!steps.length) return 0;
      await planEdit.applyChanges(id, steps, { tool: 'op-text', at: new Date().toISOString() });
      await put(id, PAGES, (n) => { n.pages = Object.assign({}, n.pages, made); });
      return steps.length;
    }
    /** The page a section was on. @param {any} notes @param {string} avsnitt @returns {number|null} */
    const pageOf = (notes, avsnitt) => (noteOf(notes, PAGES).pages || {})[avsnitt] || null;

    const factsOf = (r) => { try { return JSON.parse(r.egenskaper || '{}') || {}; } catch (_e) { return {}; } };
    /** An area's old heading: as the legend had it, else its precision. @param {any} r */
    const headingOf = (r) => flat(factsOf(r).ursprungligRubrik || r.precisering);
    const isContent = (r) => !['plangeometri', 'underlag'].includes(str(r.tema));
    const found = (text, words) => new RegExp(`(?<![\\p{L}\\p{N}])${words.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+')}(?![\\p{L}\\p{N}])`, 'iu').exec(text);
    /** The paragraph that has the words, cut round them. */
    function quoteOf(text, words) {
      const p = str(text).split('\n').find((x) => found(x, words)); const s = flat(p === undefined ? text : p); if (s.length <= QUOTE) return s;
      const hit = p === undefined ? null : found(s, words); const from = Math.max(0, Math.min(s.length - QUOTE, (hit ? hit.index : 0) - QUOTE / 3)); return (from ? '…' : '') + s.slice(from, from + QUOTE).trim() + '…';
    }
    /**
     * The links the text speaks for and the plan lacks: one proposal per section and reason, the surest first.
     * @param {Awaited<ReturnType<typeof sectionsOf>>} sections @param {any[]} rows @param {any} notes
     * @returns {Array<{id: string, avsnitt: string, dokument: string, rubrik: string, page: number|null, why: 'heading'|'name'|'text', label: string, ids: string[], quote: string, out: boolean}>}
     */
    function proposals(sections, rows, notes) {
      const areas = (rows || []).filter((r) => r.objektid && isContent(r)); const out = new Set(noteOf(notes, LEFT).areas.map((a) => a.id)); const list = [];
      const headings = new Map(); for (const r of areas) { const label = headingOf(r); const k = fold(label); if (k.length < 3) continue; if (!headings.has(k)) headings.set(k, { label, ids: [] }); headings.get(k).ids.push(str(r.objektid)); }
      const names = new Map(); for (const r of areas) { const label = flat(r.namn); const k = fold(label); if (k.length < 3) continue; if (!names.has(k)) names.set(k, { label, ids: [] }); names.get(k).ids.push(str(r.objektid)); }
      for (const s of sections) {
        const has = new Set(s.ids); const seen = new Set(); const both = s.rubrik + '\n' + s.text;
        const add = (why, label, ids) => {
          const left = ids.filter((x) => !has.has(planLinks.key(x)) && !seen.has(x)); if (!left.length) return; left.forEach((x) => seen.add(x));
          const id = [s.dokument, s.avsnitt, why, fold(label)].join('|'); list.push({ id, avsnitt: s.avsnitt, dokument: s.dokument, rubrik: s.rubrik, page: pageOf(notes, s.avsnitt), why, label, ids: left, quote: quoteOf(s.text || s.rubrik, label), out: out.has(id) });
        };
        for (const h of headings.values()) if (found(s.rubrik, h.label)) add('heading', h.label, h.ids);
        for (const n of names.values()) if (found(both, n.label)) add('name', n.label, n.ids);
        for (const h of headings.values()) if (/\S\s+\S/.test(h.label) && found(s.text, h.label)) add('text', h.label, h.ids);
      }
      const order = ['heading', 'name', 'text']; return list.map((p, i) => ({ p, i })).sort((a, b) => order.indexOf(a.p.why) - order.indexOf(b.p.why) || a.i - b.i).map((x) => x.p);
    }
    /** A proposal's areas linked to its section, one step to undo. @param {string} id @param {any} p */
    const approve = (id, p) => planEdit.link(id, { avsnitt: p.avsnitt, dokument: p.dokument }, p.ids);
    /** A proposal left out, or taken back. @param {string} id @param {string} key @param {boolean} out */
    const leave = (id, key, out) => put(id, LEFT, (n) => { n.areas = n.areas.filter((a) => a.id !== key).concat(out ? [{ id: key }] : []); });

    return { divide, documents, read, sectionsOf, take, pageOf, proposals, approve, leave, headingOf, factsOf, isContent, noteOf, put };
  });
})();
