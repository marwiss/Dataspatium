// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What a clash result is worked by (P-272, P-409). `analyse` sorts it (analysis/clash-triage) and gives each clash its key
 * (analysis/clash keyOf), its state against the previous run and whether it is approved, and the groups, each under the element its
 * clashes share. `matrix` counts the clashes per pair of files, disciplines or responsible parties (data/model-parties, P-86), and `pick` gives those of one cell, state or group.
 *
 * The previous run is kept in the model's own file (data/clash-store), one per kind of check (`signature`: the kind, its measures and
 * the chosen types and conditions), so that a changed tolerance is not taken for resolved clashes.
 * A clash is compared only where the previous run looked: `pairs` names the pairs of files checked, by the files' marks, which a new
 * export keeps. A pair no run has checked gives clashes without a state, and one left out of this run keeps what was found before.
 * An approval is kept per clash, not per group: a clash that later joins an approved group is not approved, and shows. It is one of the
 * model's approvals of findings (data/approvals), with the reason, and holds while the clash measures the same (P-908).
 * A clash whose parts were made one goes by what its parts had too, state and approval (analysis/clash-earlier, P-2720).
 * Long lists are worked a slice at a time.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/clash-review', ['data/clash-store', 'analysis/clash', 'analysis/clash-triage', 'data/approvals', 'analysis/clash-sides', 'analysis/clash-earlier'], (store, clash, triage, approvals, conditions, earlier) => {
    const STATUSES = ['open', 'all', 'new', 'remaining', 'resolved', 'approved'];
    const BY = ['file', 'discipline', 'party'];
    const fileOf = store.fileOf;
    const pairOf = (a, b) => [a, b].sort().join(' | ');

    /** The kind of a check, whose runs are compared with each other. @param {any} result @returns {string} */
    function signature(result) {
      const s = result.spec;
      const types = (x) => ((x && x.types) || []).slice().sort().join(',');
      const sides = s.mode === 'matrix' ? [] : Array.isArray(s.files) ? (s.sets ? [s.sets.a, s.sets.b].map((x) => types({ types: x })) : []) : [types(s.a), types(s.b)];
      if (s.only) ['a', 'b'].forEach((k, i) => { sides[i] = (sides[i] || '') + conditions.textOf(s.only[k]); });
      const typed = sides.filter(Boolean).length ? sides.sort().join(' / ') : '';
      const measure = s.mode === 'matrix' ? s.distances || '' : String(s.mode === 'clearance' ? s.clearance : s.tolerance);
      return [result.server ? 'server' : 'here', s.mode, measure, typed].join(';');
    }
    /** The pairs of files a check looked at, by the files' marks. @param {any} result @returns {string[]} */
    function pairsOf(result) {
      const s = result.spec;
      const files = result.files && result.files.length ? result.files.map((f) => ({ id: f.datasetId, key: f.key })) : [s.a, s.b].filter(Boolean).map((x) => ({ id: x.datasetId, key: x.datasetId }));
      const keyOf = (id) => (files.find((f) => f.id === id) || { key: id }).key;
      if (!Array.isArray(s.files)) return [pairOf(keyOf(s.a.datasetId), keyOf(s.b.datasetId))];
      const out = [];
      for (let i = 0; i < files.length; i++) for (let j = s.within ? i : i + 1; j < files.length; j++) out.push(pairOf(files[i].key, files[j].key));
      return out;
    }

    /**
     * A run set against the previous one of its kind. Pure.
     * @param {{pairs: string[], clashes: Map<string, any>}|null} before @param {string[]} pairs this run's @param {any[]} clashes
     * @param {string[]} keys the clashes' keys @param {(c: any) => string[]} [was] the keys a clash's parts had
     * @returns {{states: string[], resolved: any[], kept: {pairs: string[], clashes: Map<string, any>}}} states: 'new', 'remaining', or
     *   '' where no run had looked; kept: what the next run is set against
     */
    function compare(before, pairs, clashes, keys, was = () => []) {
      const looked = new Set(before ? before.pairs : []); const now = new Set(pairs); const found = new Set(keys);
      const had = clashes.map((c, i) => { if (!before) return false; let any = before.clashes.has(keys[i]); for (const key of was(c)) if (before.clashes.has(key)) { any = true; found.add(key); } return any; });
      const states = clashes.map((c, i) => (!looked.has(pairOf(fileOf(c.a), fileOf(c.b))) ? '' : had[i] ? 'remaining' : 'new'));
      const resolved = []; const kept = new Map();
      if (before) for (const [key, c] of before.clashes) {
        if (!now.has(pairOf(fileOf(c.a), fileOf(c.b)))) kept.set(key, c); else if (!found.has(key)) resolved.push(c);
      }
      clashes.forEach((c, i) => kept.set(keys[i], c));
      return { states, resolved, kept: { pairs: Array.from(new Set((before ? before.pairs : []).concat(pairs))), clashes: kept } };
    }
    /**
     * Sets a new run against the previous one of its kind, and keeps it with the model for the next (data/clash-store).
     * @param {string} datasetId the host @param {any} result
     * @returns {Promise<{since: string|null, states: string[], keys: string[], resolved: any[], approved: Map<string, any>, changed: Map<string, any>}>}
     *   since: when the previous run was, or null; approved and changed: as `standing`
     */
    async function record(datasetId, result) {
      const clashes = result.clashes || [];
      const keys = await triage.inSlices(clashes, clash.keyOf);
      const answer = await store.replace(datasetId, signature(result), (before) => {
        const got = compare(before, pairsOf(result), clashes, keys, (c) => earlier.keysOf(c).map((x) => x.key));
        // A run of the same kind that looked at none of these pairs is nothing to compare with (L58).
        const looked = !!before && pairsOf(result).some((p) => before.pairs.includes(p));
        return { run: got.kept, answer: { since: looked ? before.at : null, states: got.states, keys, resolved: got.resolved } };
      });
      return Object.assign(answer, standing(await store.approvals(datasetId), clashes.map((c, i) => ({ key: keys[i], clash: c })), !!result.server));
    }
    /**
     * The approvals that hold, and those that ended since the clash measures something else now; `parts`: given for so many of its parts, before they were one. @param {Map<string, any>} given
     * @param {Array<{key: string, clash: any}>} rows the clashes there are @param {boolean} server whether the server measured them @returns {{approved: Map<string, any>, changed: Map<string, any>}}
     */
    function standing(given, rows, server) {
      const approved = new Map(given); const changed = new Map();
      for (const x of rows) { const by = given.get(x.key); if (by && !approvals.holds(by.value, store.valueOf(x.clash, server))) { approved.delete(x.key); changed.set(x.key, by); } if (by) continue; const parts = earlier.of(x.clash, given, store.valueOf(x.clash, server)); if (parts) (parts.stands ? approved : changed).set(x.key, Object.assign({}, parts.by, { parts: parts.keys.length })); }
      return { approved, changed };
    }
    /**
     * Approves clashes with a reason, or takes the approval back. @param {string} datasetId the host @param {Array<{key: string, clash: any}>} rows @param {boolean} on
     * @param {{who?: string, why?: string, server?: boolean}} [said] @returns {Promise<Map<string, any>>} every approval given
     */
    async function approve(datasetId, rows, on, said = {}) {
      const list = rows.map((x) => ({ key: x.key, value: store.valueOf(x.clash, said.server) }));
      // Taken back for the whole, it is taken back for its parts too, or theirs would stand for it again.
      if (!on) { const given = await store.approvals(datasetId); const seen = new Set(rows.map((x) => x.key)); for (const x of rows) for (const { key } of earlier.keysOf(x.clash)) if (given.has(key) && !seen.has(key)) { seen.add(key); list.push({ key, value: given.get(key).value }); } }
      return store.approve(datasetId, list, on, { who: said.who, why: said.why, n: rows.length });
    }

    /**
     * The clashes of a list with all that they are sorted, counted and picked by, critical and deepest first.
     * @param {any[]} clashes @param {{names?: Record<string, string>, keys?: string[], states?: string[], state?: string, party?: (datasetId: string, id: number, parts?: number[]) => string}} options party: who
     *   answers for an element; names: the
     *   models' by dataset id; state: the same for all (the resolved)
     * @returns {Promise<{rows: any[], groups: any[]}>} rows: {clash, sort, key, state}; groups: {id, head, label, clashes, rows, severity}
     */
    async function analyse(clashes, options = {}) {
      const sorted = await triage.triageInSlices(clashes, { names: options.names });
      const keys = options.keys || await triage.inSlices(clashes, (c) => c.key || clash.keyOf(c));
      const byId = new Map();
      const rows = await triage.inSlices(triage.order(clashes, sorted), (i) => {
        const row = { clash: clashes[i], sort: sorted[i], key: keys[i], state: options.state || (options.states || [])[i] || '' };
        if (options.party) row.parties = [clashes[i].a, clashes[i].b].map((x) => options.party(x.datasetId, x.id, (x.hitParts || []).flatMap((/** @type {any} */ p) => (p.id === undefined ? [] : [p.id]))));
        let g = byId.get(sorted[i].group);
        // The rows come the most severe first, so a group's severity is its first's, and the groups come in the same order.
        if (!g) { g = { id: sorted[i].group, head: clashes[i][sorted[i].head], label: sorted[i].groupLabel, severity: sorted[i].severity, rows: [], clashes: [] }; byId.set(g.id, g); }
        g.rows.push(row); g.clashes.push(clashes[i]);
        return row;
      });
      return { rows, groups: Array.from(byId.values()) };
    }
    /** What a row is by: its file, discipline or party ('' for none said) on each side. */
    const sidesOf = (row, by) => (by === 'party' ? row.parties || ['', ''] : by === 'file' ? [fileOf(row.clash.a), fileOf(row.clash.b)] : [row.sort.a, row.sort.b]);
    /** A cell's id, the same whichever side is A. @param {string} a @param {string} b */
    const cellOf = pairOf;
    /**
     * The coordination matrix: the clashes per pair of files, disciplines or parties.
     * @param {any[]} rows analyse's @param {string} by file, discipline or party @param {string[]} axis the files' marks, or the disciplines in order
     * @returns {{axis: string[], counts: Map<string, number>}} axis: the files given, or the disciplines or parties that clash
     */
    function matrix(rows, by, axis) {
      const counts = new Map(); const seen = new Set();
      for (const row of rows) {
        const [a, b] = sidesOf(row, by); const id = cellOf(a, b);
        counts.set(id, (counts.get(id) || 0) + 1); seen.add(a); seen.add(b);
      }
      return { axis: by === 'party' ? Array.from(seen).sort((x, y) => Number(!x) - Number(!y) || x.localeCompare(y)) : by === 'file' ? axis : axis.filter((x) => seen.has(x)), counts };
    }
    /** Whether a row is of a status (the resolved are a list of their own). @param {any} row @param {string} status @param {Map<string, any>} approved */
    function hasStatus(row, status, approved) {
      if (status === 'all' || status === 'resolved') return true;
      if (status === 'approved') return approved.has(row.key);
      if (status === 'open') return !approved.has(row.key);
      return row.state === status;
    }
    /** The rows of one cell of the matrix and one group; '' for any. @param {any[]} rows @param {{by: string, cell?: string, group?: string}} f */
    function pick(rows, f) {
      return rows.filter((row) => (!f.cell || cellOf(...sidesOf(row, f.by)) === f.cell) && (!f.group || row.sort.group === f.group));
    }

    return { STATUSES, BY, signature, pairsOf, compare, record, standing, approve, analyse, matrix, cellOf, hasStatus, pick };
  });
})();
