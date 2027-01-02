// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A delivery plan ticked off (P-3336): each delivery is received, approved or missing, with its day, in three date columns of the plan's
 * own table (data/delivery-plan), which are added with the first mark and go with it as CSV and everywhere else. What a delivery is follows
 * from them: approved before received before missing. Missing takes the other two days away; a day given anew replaces the old.
 *
 * Approving is the person's (B-402): only the card in Kontrollera does it. The commands' step writes the other two and leaves an approved
 * delivery alone, and any other step for an AI that leaves the approvals otherwise than they were is rolled back (data/recipes). A plan that
 * is made for an AI with approvals in it is taken away again (`guarded`, run around every command that writes; the bridges to Python and R
 * ask data/approval-guard), but for a whole copy of a plan, which says what the plan says.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/delivery-marks', ['data/operations', 'data/datasets'], (ops, datasets) => {
    /** The columns a table must have to be read as a delivery plan, as in data/delivery-plan, which is loaded with the issues and not with the recipes. */
    const NEEDED = ['leverans', 'datum', 'format'];
    /** The columns of the marks, the one that holds before the others first. */
    const MARKS = ['godkand', 'mottagen', 'saknas']; const APPROVED = 'godkand'; const OP = 'delivery_mark';
    const str = (/** @type {any} */ v) => (v === null || v === undefined ? '' : String(v)).trim(); const q = (/** @type {string} */ n) => datasets.quoteIdent(n);
    /** @param {string[]} names the columns of a table */
    const isPlan = (names) => NEEDED.every((c) => names.includes(c));
    /** What a delivery is, and since when. @param {Record<string, any>} row @returns {{state: string, day: string}} state: one of MARKS, '' when nothing is said */
    function stateOf(row) { const state = MARKS.find((c) => str(row[c])) || ''; return { state, day: state ? str(row[state]).slice(0, 10) : '' }; }
    /** Whether a text is a day there is. @param {string} v */
    const isDay = (v) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v); if (!m) return false; const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))); return d.toISOString().slice(0, 10) === v; };

    /** The deliveries of a plan with what each is, by the row's own number. @param {string} id @returns {Promise<Array<{rowid: number, nr: number, leverans: string, datum: string, state: string, day: string, marks: Record<string, string>}>>} nr: its place among the plan's rows, from 1 */
    async function read(id) {
      const names = (await datasets.columns(id)).map((/** @type {any} */ c) => c.name); if (!isPlan(names)) throw new Error(D.t('delivery.err.plan', { columns: NEEDED.join(', ') }));
      const { engine } = await datasets.ensureOpen(id); const got = await engine.exec(`select rowid, ${names.map(q).join(', ')} from data order by rowid`);
      return (got[0] ? got[0].values : []).filter((/** @type {any[]} */ r) => r.slice(1).some((v) => str(v))).map((/** @type {any[]} */ r, /** @type {number} */ i) => {
        const row = Object.fromEntries(names.map((/** @type {string} */ c, /** @type {number} */ k) => [c, r[k + 1]]));
        return Object.assign({ rowid: Number(r[0]), nr: i + 1, leverans: str(row.leverans), datum: str(row.datum).slice(0, 10), marks: Object.fromEntries(MARKS.map((c) => [c, str(row[c]).slice(0, 10)])) }, stateOf(row));
      });
    }
    /** The approvals a table holds, as one text to compare before and after a step; '' where it is no delivery plan. @param {any} engine @returns {Promise<string>} */
    async function approvalsIn(engine) {
      const info = await engine.exec('pragma table_info(data)'); const names = (info[0] ? info[0].values : []).map((/** @type {any[]} */ r) => String(r[1])); if (!isPlan(names) || !names.includes(APPROVED)) return '';
      const got = await engine.exec(`select leverans, ${APPROVED} from data where ${APPROVED} is not null and trim(${APPROVED}) <> '' order by 1, 2`); return got[0] ? JSON.stringify(got[0].values) : '';
    }
    /** @param {string} id */
    const approvals = async (id) => { const { engine } = await datasets.ensureOpen(id); return approvalsIn(engine); };
    /** The copies an AI may have, for a flow or code around the command that made one. @type {Set<string>} */ const copies = new Set();
    /**
     * Runs a command for an AI: what it made is taken away again when a delivery plan among it holds approvals. Only what the answer names was
     * made by the command, since the person may make something of their own meanwhile. @template T @param {() => Promise<T>} fn @param {boolean} [copy] the command copies a dataset whole @returns {Promise<T>}
     */
    async function guarded(fn, copy = false) {
      const made = /** @type {string[]} */ ([]); const stop = datasets.subscribe((/** @type {string} */ type, /** @type {any} */ x) => { if (type === 'created' && x && x.id) made.push(x.id); });
      let out; try { out = await fn(); } finally { stop(); } if (!made.length) return out;
      const said = JSON.stringify(out === undefined ? null : out); const mine = made.filter((id) => !copies.has(id) && said.includes(id)); let hit = false;
      for (const id of mine) { const d = await datasets.get(id); if (!d || (d.kind && d.kind !== 'table') || !(await approvals(id))) continue; if (copy) copies.add(id); else hit = true; }
      if (!hit) return out;
      for (const id of mine) if (await datasets.get(id)) await datasets.remove(id);
      throw new Error(D.t('commands.err.person'));
    }
    ops.define({
      id: OP, group: 'rows', manualPreview: true, internal: true,
      params: [{ name: 'rowid', type: 'number', required: true }, { name: 'mark', type: 'text', required: true }, { name: 'day', type: 'text' }],
      async apply(ctx, p) {
        if (!MARKS.includes(p.mark)) throw new Error(D.t('delivery.err.mark')); const day = str(p.day); if (day && !isDay(day)) throw new Error(D.t('delivery.err.day'));
        // Whoever asks for an AI writes no approval, and takes none away.
        const has = !!ctx.column(APPROVED); const there = await ctx.engine.exec(`select ${has ? q(APPROVED) : 'null'} from data where rowid = ?`, [Number(p.rowid)]); if (!there[0] || !there[0].values.length) throw new Error(D.t('op.err.rowid', { rowid: String(p.rowid) }));
        if (ctx.ai && (p.mark === APPROVED || str(there[0].values[0][0]))) throw new Error(D.t('commands.err.person'));
        for (const name of ['mottagen', 'godkand', 'saknas']) if (!ctx.column(name)) { await ctx.engine.run(`alter table data add column ${q(name)} TEXT`); ctx.addColumn({ name, type: 'date', label: D.t('delivery.mark.' + name) }); }
        const set = /** @type {Array<[string, string|null]>} */ ([[p.mark, day || null]]); if (p.mark === 'saknas' && day) set.push(['mottagen', null], ['godkand', null]);
        return { rows: await ctx.engine.run(`update data set ${set.map(([c]) => q(c) + ' = ?').join(', ')} where rowid = ?`, set.map(([, v]) => v).concat(/** @type {any} */ (Number(p.rowid)))) };
      },
      toSQL: () => ['-- ' + D.t('op.' + OP)],
      toR: () => '# ' + D.t('op.' + OP),
    });
    /** Marks a delivery, as one step that Ångra takes back; no day takes the mark away. @param {string} id @param {{rowid: number, leverans: string}} one @param {string} mark @param {string} day @param {any} [options] recipes.apply's */
    async function mark(id, one, mark, day, options = {}) {
      const words = D.t(day ? 'delivery.step' : 'delivery.step.off', { name: one.leverans || String(one.rowid), mark: D.t('delivery.mark.' + mark), day });
      return D.require('data/recipes').apply(id, OP, { rowid: one.rowid, mark, day }, Object.assign({ description: words, undoLabel: words }, options));
    }
    return { NEEDED, MARKS, APPROVED, OP, isPlan, isDay, stateOf, read, mark, approvals, approvalsIn, guarded };
  });
})();
