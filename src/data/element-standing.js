// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Which of a model's elements are new, and which stand already, are to be taken down or are temporary (P-2483), as IFC says it: `Status`
 * (PEnum_ElementStatus) in the element's Pset_*Common. The element's own value goes before its type's, and a part that says nothing has its
 * whole's. A door, a window or whatever else fills an opening and says nothing has that of the wall it is in (IfcRelFillsElement and
 * IfcRelVoidsElement, P-2509), which is told, since a new window may be put in a wall that stands. An element that says nothing at all counts as new, as before: nothing is guessed. A new building's climate impact, cost and
 * quantities are those of what is NEW; the other three are left out and told by number, with the reason.
 * What is reused has no place in IFC's Status, so it is not told apart here. Pure but for `read` and `among`, which ask the model's tables.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/element-standing', [], () => {
    /** The values that say that an element is not new, the one that decides first where an element has several. */
    const LEFT = ['DEMOLISH', 'EXISTING', 'TEMPORARY'];
    /** @typedef {{status: string, n: number, ids: number[]}} Group */

    /** One of NEW, DEMOLISH, EXISTING and TEMPORARY, or '' for any other value; NEW among several counts as new. @param {any} value as the property table has it */
    function wordOf(value) {
      const words = String(value === null || value === undefined ? '' : value).toUpperCase().split(/[^A-Z]+/);
      return words.includes('NEW') ? 'NEW' : LEFT.find((w) => words.includes(w)) || '';
    }
    /** What each element says for itself, or by its type. @param {Array<[any, any, any]>} rows id, value and source ('objekt' or 'typ') @returns {Map<number, string>} */
    function saidOf(rows) {
      const out = new Map(); const own = new Set();
      for (const [id, value, source] of rows) { const el = Number(id); const mine = source === 'objekt'; if (out.has(el) && (own.has(el) || !mine)) continue; out.set(el, wordOf(value)); if (mine) own.add(el); }
      return out;
    }
    /**
     * With the parts that say nothing given what their whole says, and then what fills an opening what its wall says.
     * @param {Array<{id: number, parent?: number|null, host?: number|null}>} elements `host` the element whose opening it fills @param {Map<number, string>} said
     * @param {Set<number>} [hosted] filled with those that have it from a wall @returns {Map<number, string>} those that say something
     */
    function placed(elements, said, hosted) {
      const by = new Map(elements.map((e) => [e.id, e])); const out = new Map();
      for (const e of elements) {
        // Its own, its wholes' from the nearest out, and only then the wall's of the nearest that is in one.
        const seen = new Set(); const walls = /** @type {any[]} */ ([]); let turn = false;
        for (let at = /** @type {any} */ (e.id); at !== null && at !== undefined && !seen.has(at);) {
          seen.add(at); const word = said.get(at); if (word) { out.set(e.id, word); if (turn && hosted) hosted.add(e.id); break; }
          const el = by.get(at); if (el && el.host !== null && el.host !== undefined) walls.push(el.host);
          at = el ? el.parent : null; if ((at === null || at === undefined || seen.has(at)) && walls.length) { at = walls.shift(); turn = true; }
        }
      }
      return out;
    }
    /** @param {string|undefined} word */
    const isLeft = (word) => !!word && LEFT.includes(word);
    /** @param {(sql: string) => Promise<any[][]>} ask answers a question to the model's own tables with its rows @returns {Promise<Map<number, string>>} saidOf's */
    const read = async (ask) => saidOf(/** @type {any} */ (await ask("select id, varde, kalla from _properties where namn = 'Status' and uppsattning like 'Pset\\_%Common' escape '\\' and varde is not null and varde <> ''")));

    /**
     * The elements of a model that say one of some words, themselves, by their type, as a part of a whole that does or in the opening of a wall that does (P-2484, P-2509): what is to be
     * demolished takes no part in a clash and does not keep the warmth in. @param {(sql: string) => Promise<any[][]>} ask read's @param {string[]} words @returns {Promise<Set<number>>}
     */
    async function among(ask, words) {
      const said = await read(ask); if (!Array.from(said.values()).some((w) => words.includes(w))) return new Set();
      return new Set(Array.from(await placedIn(ask, said)).filter(([, w]) => words.includes(w)).map(([id]) => id));
    }
    /** What every element of a model says, as `among` reckons it. @param {(sql: string) => Promise<any[][]>} ask read's @param {Map<number, string>} [read1] what `read` has read already @returns {Promise<Map<number, string>>} */
    async function placedIn(ask, read1) {
      const said = read1 || await read(ask); if (!said.size) return new Map();
      const parents = new Map(Array.from(said.keys(), (id) => /** @type {[number, number|null]} */ ([id, null])));
      for (const [text] of await ask("select attribut from _entities where upper(typ) = 'IFCRELAGGREGATES'")) {
        const m = /#(\d+)\s*,\s*\(([#\d,\s]+)\)\s*$/.exec(String(text || '')); if (!m) continue;
        for (const x of m[2].match(/\d+/g) || []) parents.set(Number(x), Number(m[1]));
      }
      const cut = new Map(); const hosts = new Map(); const pairs = [];
      for (const [typ, text] of await ask("select upper(typ), attribut from _entities where upper(typ) in ('IFCRELVOIDSELEMENT', 'IFCRELFILLSELEMENT')")) {
        const m = /#(\d+)\s*,\s*#(\d+)[\s)]*$/.exec(String(text || '')); if (!m) continue;
        if (typ === 'IFCRELVOIDSELEMENT') cut.set(Number(m[2]), Number(m[1])); else pairs.push([Number(m[1]), Number(m[2])]);
      }
      for (const [opening, el] of pairs) if (cut.has(opening)) { hosts.set(el, cut.get(opening)); if (!parents.has(el)) parents.set(el, null); }
      return placed(Array.from(parents, ([id, parent]) => ({ id, parent, host: hosts.get(id) })), said);
    }
    /** The question to a model's engine, as `read` and `among` ask it. @param {any} engine @returns {(sql: string) => Promise<any[][]>} */
    const askOf = (engine) => async (sql) => { const r = await engine.exec(sql); return r[0] ? r[0].values : []; };
    /** What is no part of the finished building. */ const GONE = ['DEMOLISH', 'TEMPORARY'];
    /** So many elements left out of the finished building in words, '' for none. @param {number} [count] */
    const goneText = (count) => (count ? D.t('standing.gone', { n: n(count) }) : '');

    /** A note with that after it. @param {number} count @param {string} note */
    const withGone = (count, note) => [note, goneText(count)].filter(Boolean).join(' ');

    /**
     * Those left out, by status, and how many of the rest say nothing. A whole counted in its parts is not told itself.
     * @param {Array<{id: number, left?: string, status?: string, hasParts?: boolean, hosted?: boolean}>} left @param {Array<{id: number, status?: string, hasParts?: boolean}>} counted
     * @returns {{groups: Group[], n: number, unsaid: number, hosted: number, hostedIds: number[]}} `hosted` those left out that have their status from the wall they are in
     */
    function summary(left, counted) {
      const alone = (left || []).filter((e) => !e.hasParts);
      const groups = LEFT.map((status) => { const ids = alone.filter((e) => e.left === status).map((e) => e.id); return { status, n: ids.length, ids }; }).filter((g) => g.n);
      return { groups, n: alone.length, hosted: alone.filter((e) => e.hosted).length, hostedIds: alone.filter((e) => e.hosted).map((e) => e.id), unsaid: groups.length ? (counted || []).filter((e) => !e.hasParts && !e.status).length : 0 };
    }
    const n = (/** @type {number} */ v) => D.require('ui/i18n').formatNumber(v);
    /** What is left out and why, a sentence a status, those that follow their wall, and what is counted for want of a status. @param {{groups: Group[], n: number, unsaid: number, hosted?: number}} s @returns {string[]} */
    const lines = (s) => s.groups.map((g) => D.t('standing.left.' + g.status, { n: n(g.n) })).concat(s.hosted ? [D.t('standing.hosted', { n: n(s.hosted) })] : [], s.unsaid ? [D.t('standing.unsaid', { n: n(s.unsaid) })] : []);
    /** The same in one text, '' when nothing is left out. @param {{groups: Group[], n: number, unsaid: number, hosted?: number}} s */
    const text = (s) => (s.n ? [D.t('standing.head', { n: n(s.n) })].concat(lines(s)).join(' ') : '');
    return { LEFT, GONE, wordOf, saidOf, placed, isLeft, read, among, placedIn, askOf, goneText, withGone, summary, lines, text };
  });
})();
