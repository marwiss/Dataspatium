// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What a comprehensive plan holds besides its areas and words, as rows that data/plan-merge merges as it does the areas: the decisions
 * (`beslutslista`), the underlag, one row for each document, and the references to the plan's documents (data/op-model has the forms).
 *
 * A record is known by its identity where it has one, then by its number or address, then by what it is called. The plan's words about
 * its own decision are facts and merge as such; in the list they stay as each side's file had them (`decisionsOf` puts them together).
 * A copy that has none of a list, not even an empty one, says nothing of it.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/plan-merge-op', ['data/op-model'], (model) => {
    const str = (v) => (v === null || v === undefined ? '' : String(v)).trim();
    const list = (v) => (Array.isArray(v) ? v : []).filter((x) => x && typeof x === 'object');
    /** The columns whose words the plan's own decision has as facts. */
    const OWN = ['organisation', 'orgnr', 'instans', 'diarienummer', 'handelse'];
    const REFERENCE = ['namn', 'kortnamn', 'specifikReferens', 'identitet', 'producentensIdentitet', 'tidsstampel', 'avser', 'namnrymd', 'lank', 'datumangivelse'];
    const DECISION = ['organisation', 'orgnr', 'instans', 'diarienummer', 'handelse', 'paverkar', 'dokument', 'underlagsmaterial', 'rubrik', 'innehall', 'arkividentitet', 'versionGiltigFran'];
    const LISTS = new Set(['handelse', 'paverkar', 'dokument', 'underlagsmaterial']);

    const named = (r) => str(r.producentensIdentitet) || str(r.lank) || str(r.identitet);
    const joined = (...v) => (v.every(Boolean) ? v.map((x) => model.fold(x)).join('\u0000') : '');
    const decisionId = (d) => str(d.id).toLowerCase();
    /** The same in every word, and the how manieth of its likes: a document can be named twice. @param {any[]} rows */
    const counted = (rows) => { const seen = new Map(); return rows.map((r) => { const k = JSON.stringify([r.typ, ...REFERENCE.map((c) => r[c])]); seen.set(k, (seen.get(k) || 0) + 1); return Object.assign(r, { whole: k + seen.get(k) }); }); };
    const whole = (r) => r.whole;
    /** Each list: its fact, its rows out of the fact, and back, its columns and the ways two of its rows are known to be one. */
    const TABLES = [
      { what: 'decision', fact: 'beslutslista', cols: DECISION, idOf: (r) => decisionId(r) || str(r.diarienummer), labelOf: (r) => [str(r.src.rubrik), str(r.src.diarienummer), str(r.src.organisation)].filter(Boolean).join(' ') || str(r.id),
        ways: [decisionId, (r) => joined(r.src.diarienummer, r.src.organisation)],
        rows: (facts) => {
          const all = list(facts.beslutslista); const own = model.ownDecision(all, str(facts.beslutId), str(facts.objektid));
          return all.map((d) => { const r = { id: str(d.id), src: d }; for (const c of DECISION) if (d !== own || !OWN.includes(c)) r[c] = LISTS.has(c) ? (list(d[c]).length ? JSON.stringify(d[c]) : '') : str(d[c]); return r; });
        },
        back: (rows) => rows.map((r) => { const d = Object.assign({}, r.src); for (const c of DECISION) if (r[c] !== undefined) d[c] = LISTS.has(c) ? (r[c] ? JSON.parse(r[c]) : []) : r[c]; return model.compact(d); }) },
      { what: 'paper', fact: 'underlag', cols: ['typ'].concat(REFERENCE), idOf: (r) => str(r.typ) + ' ' + (named(r) || str(r.namn)), labelOf: (r) => [str(r.typ), model.labelOf(r)].filter(Boolean).join(': '),
        ways: [whole, (r) => joined(r.typ, named(r), str(r.specifikReferens)), (r) => joined(r.typ, named(r)), (r) => joined(r.typ, model.labelOf(r)), (r) => joined(named(r)), (r) => joined(r.src ? '' : r.typ)],
        rows: (facts) => counted(model.underlagOf(facts).flatMap((u) => (u.dokument.length ? u.dokument.map((d) => referenceRow(d, { typ: u.typ })) : [Object.assign(referenceRow({}, { typ: u.typ }), { src: null })]))),
        back: (rows) => { const by = new Map(); for (const r of rows) { const l = by.get(r.typ) || []; by.set(r.typ, l); const d = referenceBack(r); if (Object.keys(d).length) l.push(d); } return Array.from(by, ([typ, dokument]) => ({ typ, dokument })); } },
      { what: 'reference', fact: 'dokumentreferenser', cols: REFERENCE, idOf: (r) => named(r) || str(r.namn), labelOf: (r) => model.labelOf(r), ways: [whole, (r) => joined(named(r), str(r.specifikReferens)), (r) => joined(named(r)), (r) => joined(model.labelOf(r))],
        rows: (facts) => counted(list(facts.dokumentreferenser).map((d) => referenceRow(d, {}))), back: (rows) => rows.map(referenceBack) },
    ];
    /** @param {any} d @param {any} more @returns {any} */
    function referenceRow(d, more) { return Object.assign(Object.fromEntries(REFERENCE.map((c) => [c, str(d[c])])), more, { src: d }); }
    const referenceBack = (r) => model.compact(Object.assign({}, r.src, Object.fromEntries(REFERENCE.map((c) => [c, r[c]]))));

    /** A side's value in a conflict, in words: a list of events with their days, of documents by their names. @param {string} v */
    function wordsOf(v) {
      if (!/^\[/.test(v)) return v;
      try { return JSON.parse(v).map((x) => (x.handelsetyp ? [x.handelsetyp, x.datum].filter(Boolean).join(' ') : [x.objekttyp, model.labelOf(x)].filter(Boolean).join(' '))).join(', '); } catch (_err) { return v; }
    }

    /**
     * Merge the lists of three sides' facts.
     * @param {any} base @param {any} ours @param {any} theirs facts @param {any} tools `triples` and `mergeTable` of data/plan-merge, and `choices`
     * @returns {{facts: any, conflicts: any[], taken: any[], ids: {base: Map<string, string>, theirs: Map<string, string>}}} facts: only the
     *   lists that change; ids: the decisions' ids in the other sides that ours has otherwise
     */
    function merge(base, ours, theirs, { triples, mergeTable, choices }) {
      const out = { facts: {}, conflicts: /** @type {any[]} */ ([]), taken: /** @type {any[]} */ ([]), ids: { base: new Map(), theirs: new Map() } };
      for (const t of TABLES) {
        const said = theirs[t.fact] !== undefined ? theirs : base;
        if (![base, ours, said].some((s) => s[t.fact] !== undefined)) continue;
        const three = triples(t.rows(base), t.rows(ours), t.rows(said), t.ways);
        if (t.what === 'decision') for (const x of three) for (const side of ['base', 'theirs']) { const to = (x.ours || x.base || x.theirs).id; if (x[side] && to && x[side].id && decisionId(x[side]) !== to.toLowerCase()) out.ids[side].set(decisionId(x[side]), to); }
        const r = mergeTable(three, t.cols, { what: t.what, idOf: t.idOf, labelOf: t.labelOf, choices, alone: true, show: wordsOf });
        out.conflicts.push(...r.conflicts); out.taken.push(...r.taken);
        const now = t.back(r.rows);
        if (JSON.stringify(now) !== JSON.stringify(t.back(t.rows(ours)))) out.facts[t.fact] = now;
      }
      // The documents' names as a set: ours, without those theirs took away and with those they added.
      const names = (s) => (Array.isArray(s.dokument) ? s.dokument.map(str) : null); const [was, mine, other] = [base, ours, theirs].map(names);
      if (mine && other) {
        const now = mine.filter((n) => !(was && was.includes(n) && !other.includes(n))).concat(other.filter((n) => !mine.includes(n) && !(was && was.includes(n))));
        if (JSON.stringify(now) !== JSON.stringify(mine)) out.facts.dokument = now;
      }
      if (out.facts.beslutslista && ours.beslut !== undefined && ours.beslut !== out.facts.beslutslista.length) out.facts.beslut = out.facts.beslutslista.length;
      return out;
    }

    return { merge, wordsOf };
  });
})();
