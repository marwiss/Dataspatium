// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The findings of a model's checks that a person has approved (P-908), clashes too, in one table in the model's own SQLite file:
 * `_approved`, a row per finding with its key (the rule and the elements' GlobalIds), what was measured, when, the name the person
 * gave and why. It is a decision about the check and no fact about the building, so it is never written into the IFC file. It travels
 * with the model in packages, backups and GitHub, an undo of the model keeps it (data/datasets KEPT_TABLES), and an approval taken
 * back stays as a row that says so, so that the latest word counts when two copies meet (data/collab). In a copy that leaves the app
 * the review decides over the names (data/share-scan).
 *
 * An approval holds as long as what is measured is the same (`holds`); when it changes, the finding is open again by itself. The value
 * is a line of words: `12mm` lengths and other measures in thousandths, where one more or less is rounding; `@here` who measured, since
 * two that measure in different ways cannot be compared; anything else exactly. Texts out of the model are kept as short sums (`sum`),
 * so that a name in the model is not copied here. What an earlier version kept for clashes (`_clash_approved`) is moved in, once.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/approvals', ['data/datasets'], (datasets) => {
    const TABLE = '_approved'; const OLD = '_clash_approved';
    const COLUMNS = 'nyckel, varde, tid, vem, skal, godkand';
    const rowsOf = (res) => (res[0] ? res[0].values : []);
    const has = async (handle, name) => rowsOf(await handle.engine.exec("select count(*) from sqlite_master where type = 'table' and name = ?", [name]))[0][0] > 0;
    /** The clashes' measure, kept beside them by data/clash-store, as an approval's value. */
    const MEASURED = `(select nyckel, '@' || substr(kontroll, 1, instr(kontroll || ';', ';') - 1) || ' ' || cast(round(coalesce(djup, avstand) * 1000) as integer) || 'mm' as v, max(rowid)
      from _clash_found where coalesce(djup, avstand) is not null group by nyckel)`;

    /** A text as a short sum, the same for the same text. @param {any} text @returns {string} */
    function sum(text) { let a = 0x811c9dc5; for (const c of String(text)) a = Math.imul(a ^ /** @type {number} */ (c.codePointAt(0)), 0x01000193) >>> 0; return 't' + a.toString(36); }
    /** A measure in thousandths. @param {number} v @returns {string} */
    const measure = (v) => Math.round(v * 1000) + 'mm';

    /** Whether what is measured now is what was approved. @param {string} was @param {string} now @returns {boolean} */
    function holds(was, now) {
      if (!was || !now || was === now) return true;
      const a = was.split(' '); const b = now.split(' ');
      if (a[0][0] === '@' && b[0][0] === '@' && a[0] !== b[0]) return true;
      return a.length === b.length && a.every((x, i) => x === b[i] || (/^-?\d+mm$/.test(x) && /^-?\d+mm$/.test(b[i]) && Math.abs(parseInt(x, 10) - parseInt(b[i], 10)) <= 1));
    }

    /** The table made in an open model, and the clashes' old one moved into it; the later word counts. @param {any} handle @returns {Promise<boolean>} whether something was moved */
    async function table(handle) {
      await handle.engine.run(`create table if not exists ${TABLE} (nyckel text primary key, varde text, tid text, vem text, skal text, godkand integer)`);
      if (!(await has(handle, OLD))) return false;
      const measured = await has(handle, '_clash_found');
      await handle.engine.run(`insert or replace into ${TABLE} (${COLUMNS}) select o.nyckel, ${measured ? "coalesce(f.v, '')" : "''"}, o.tid, o.vem, '', o.godkand from ${OLD} o ${measured ? `left join ${MEASURED} f on f.nyckel = o.nyckel` : ''} where not exists (select 1 from ${TABLE} a where a.nyckel = o.nyckel and a.tid >= o.tid)`);
      await handle.engine.run(`drop table ${OLD}`);
      return true;
    }
    /** Saved as it is, without a new `updatedAt`: the model has not changed. */
    const keep = (id) => datasets.updateMeta(id, {}, { quiet: true });
    async function open(id) { const handle = await datasets.ensureOpen(id); if (await table(handle)) await keep(id); return handle; }
    /** One change after the other. @type {Promise<any>} */ let turn = Promise.resolve();
    function inTurn(fn) { const next = turn.then(fn); turn = next.catch(() => {}); return next; }

    /**
     * Every word given on a finding, also those taken back; a model that has none is not touched.
     * @param {any} handle @returns {Promise<Array<{key: string, value: string, at: string, who: string, why: string, on: boolean}>>}
     */
    async function words(handle) {
      if (await has(handle, OLD)) await table(handle); else if (!(await has(handle, TABLE))) return [];
      return rowsOf(await handle.engine.exec(`select ${COLUMNS} from ${TABLE}`)).map((r) => ({ key: String(r[0]), value: String(r[1] || ''), at: String(r[2] || ''), who: String(r[3] || ''), why: String(r[4] || ''), on: !!r[5] }));
    }
    /** @param {any} handle with the table made @param {any[]} list words */
    const put = (handle, list) => handle.engine.exec(`insert or replace into ${TABLE} (${COLUMNS}) select ${[0, 1, 2, 3, 4, 5].map((i) => `json_extract(value, '$[${i}]')`).join(', ')} from json_each(?)`,
      [JSON.stringify(list.map((x) => [x.key, x.value || '', x.at, x.who || '', x.why || '', x.on ? 1 : 0]))]);
    const standing = (list) => new Map(list.filter((x) => x.on).map((x) => [x.key, { at: x.at, who: x.who, why: x.why, value: x.value }]));

    /** The approvals given and not taken back, by the finding's key. @param {string} id @returns {Promise<Map<string, {at: string, who: string, why: string, value: string}>>} */
    const approvals = (id) => inTurn(async () => { const handle = await datasets.ensureOpen(id); return standing(await words((await has(handle, OLD)) ? await open(id) : handle)); });
    /**
     * Approves findings, or takes the approval back; the history notes how many, never who or why.
     * @param {string} id @param {Array<{key: string, value?: string}>} list @param {boolean} on @param {{who?: string, why?: string, action?: string, words?: string}} [said] the name
     *   and the reason the person gave; action and words: the history's kind and its text
     * @returns {Promise<Map<string, {at: string, who: string, why: string, value: string}>>}
     */
    const approve = (id, list, on, said = {}) => inTurn(async () => {
      const handle = await open(id); const at = new Date().toISOString();
      const who = String(said.who || '').trim().slice(0, 80); const why = String(said.why || '').trim().slice(0, 1000);
      await put(handle, list.map((x) => ({ key: x.key, value: x.value || '', at, who, why, on })));
      await datasets.appendLog(handle, said.action || 'approval', { description: said.words || D.t(on ? 'approve.log.approved' : 'approve.log.reopened', { n: list.length }) });
      await keep(id);
      return standing(await words(handle));
    });
    /** Words from another copy of the model go in where they are later than the ones here. @param {string} id @param {any[]} list words() of the other @returns {Promise<number>} */
    const merge = (id, list) => inTurn(async () => {
      if (!list.length) return 0;
      const handle = await open(id); const here = new Map((await words(handle)).map((x) => [x.key, x.at]));
      const later = list.filter((x) => !here.has(x.key) || String(here.get(x.key)) < x.at);
      if (later.length) { await put(handle, later); await keep(id); }
      return later.length;
    });

    return { TABLE, OLD, sum, measure, holds, table, put, words, approvals, approve, merge };
  });
})();
