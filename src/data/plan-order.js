// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The order a comprehensive plan is built out in (P-1268): the areas' `utbyggnadsordning` is words in the exchange ("Etapp 1", "1. Kort
 * sikt", "2030–2040"), so the order between the stages is read from the words themselves, by the first number in them and then by the
 * alphabet. To change the order is therefore to change the numbers: the stages keep their names and trade numbers, and stages without
 * numbers of their own get one in front. A number that is a year says when, and is never changed here.
 * Nothing here touches the DOM or the network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/plan-order', ['data/plan-edit'], (planEdit) => {
    const str = (v) => (v === null || v === undefined ? '' : String(v)).replace(/\s+/g, ' ').trim();
    const fold = (v) => str(v).toLowerCase();
    /** From here a number in the words is a year. */
    const YEAR = 1900;
    const numberIn = (v) => { const m = /\d+/.exec(str(v)); return m ? Number(m[0]) : Infinity; };
    /** @param {string} a @param {string} b */
    const byWords = (a, b) => { const x = numberIn(a); const y = numberIn(b); return x === y ? str(a).localeCompare(str(b), 'sv', { numeric: true }) : x < y ? -1 : 1; };
    /** Whether a row is content that may have a stage: not the plan's own boundary, nor its underlag. @param {any} row */
    const content = (row) => !!str(row.objektid) && !planEdit.NO_GROUP.has(str(row.tema));

    /**
     * The stages of the plan's areas, the first to be built first, and the areas without one.
     * @param {any[]} rows @returns {{stages: Array<{name: string, rows: any[]}>, without: any[]}}
     */
    function stagesOf(rows) {
      const by = new Map(); const without = [];
      for (const row of rows) {
        if (!content(row)) continue;
        const name = str(row.utbyggnadsordning);
        if (!name) { without.push(row); continue; }
        const s = by.get(fold(name)) || { name, rows: [] }; s.rows.push(row); by.set(fold(name), s);
      }
      return { stages: Array.from(by.values()).sort((a, b) => byWords(a.name, b.name)), without };
    }
    /** Whether the order between the stages may be changed: there are several, and none is told by its years. @param {Array<{name: string}>} stages */
    const movable = (stages) => stages.length > 1 && !stages.some((s) => { const n = numberIn(s.name); return n !== Infinity && n >= YEAR; });
    /**
     * A stage moved one step: the new name of every stage whose name must change.
     * @param {Array<{name: string}>} stages in their order @param {number} at @param {-1|1} by @returns {Map<string, string>} old name → new name
     */
    function moved(stages, at, by) {
      const out = new Map(); const to = at + by;
      if (!movable(stages) || !stages[at] || !stages[to]) return out;
      const next = stages.map((s) => s.name); [next[at], next[to]] = [next[to], next[at]];
      const had = stages.map((s) => numberIn(s.name));
      const own = had.every((n, i) => n !== Infinity && (!i || n > had[i - 1]));
      next.forEach((name, i) => {
        const n = own ? had[i] : i + 1; const now = numberIn(name) === Infinity ? `${n}. ${name}` : name.replace(/\d+/, String(n));
        if (now !== name) out.set(name, now);
      });
      return out;
    }
    /** The edits that give areas a stage ('' for none), each one of data/plan-edit's steps. @param {any[]} rows @param {(row: any) => string} name */
    const steps = (rows, name) => rows.filter((r) => str(r.utbyggnadsordning) !== str(name(r))).map((r) => ({ op: 'plan_area_set', params: { objektid: str(r.objektid), fields: JSON.stringify({ utbyggnadsordning: str(name(r)) }) } }));
    /** A name for a stage after the last: the last one's with the next number, or null when it has none to count on. @param {Array<{name: string}>} stages */
    function nextName(stages) {
      const last = stages[stages.length - 1]; const n = last ? numberIn(last.name) : Infinity;
      return n === Infinity || n >= YEAR ? null : last.name.replace(/\d+/, String(n + 1));
    }

    // ---- content that concerns other content ----------------------------------------------------------------------------
    const key = (v) => fold(v).replace(/[{}]/g, '');
    const factsOf = (row) => { try { const e = JSON.parse(str(row.egenskaper) || '{}'); return e && typeof e === 'object' && !Array.isArray(e) ? e : {}; } catch (_err) { return {}; } };
    /** The identities of the content a row says it concerns. @param {any} row @returns {string[]} */
    const touches = (row) => { const v = factsOf(row).berorAnnatInnehall; return (Array.isArray(v) ? v : v ? [v] : []).map(str).filter(Boolean); };
    /**
     * The edits that make areas concern the ones in `on` and no longer those in `off`; an area never concerns itself, and what an area
     * says of content that is in neither list stays. @param {any[]} rows @param {string[]} on @param {string[]} off
     */
    function touchSteps(rows, on, off) {
      const gone = new Set(off.map(key)); const out = [];
      for (const row of rows) {
        const was = touches(row); const next = was.filter((x) => !gone.has(key(x))); const have = new Set(next.map(key));
        for (const x of on) if (!have.has(key(x)) && key(x) !== key(row.objektid)) { have.add(key(x)); next.push(str(x)); }
        if (next.length === was.length && next.every((x, i) => x === was[i])) continue;
        const facts = factsOf(row); if (next.length) facts.berorAnnatInnehall = next; else delete facts.berorAnnatInnehall;
        out.push({ op: 'plan_area_set', params: { objektid: str(row.objektid), fields: JSON.stringify({ egenskaper: Object.keys(facts).length ? JSON.stringify(facts) : '' }) } });
      }
      return out;
    }
    return { stagesOf, movable, moved, steps, nextName, content, touches, touchSteps, key };
  });
})();
