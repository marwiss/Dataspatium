// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What an AI has just changed, dataset by dataset, for the views to mark (P-2840): new, changed and removed objects in 3D and the plan,
 * rows and cells in the table, places on the map. Several commands in a row are one set of marks. They stay until the person takes them
 * away or changes the dataset, and only in memory: the log (data/ai-log) is what remains.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/ai-marks', [], () => {
    /**
     * `kinds` by the element's STEP id (a model) or the row's rowid (anything else); `cells` the columns changed in a row; `columns` the
     * new ones; `removed` what is gone, with its place in WGS 84 where it had one; `before` the model's file from before the change.
     * @typedef {{by: 'elements'|'rows', kinds: Record<string, 'added'|'changed'>, cells: Record<string, string[]>, columns: string[], removed: any[], before: (() => Promise<Uint8Array|null>)|null, n: {added: number, changed: number, removed: number}, seq: number}} Marks
     */
    /** @type {Map<string, Marks>} */ const held = new Map();
    const listeners = new Set(); let seq = 0;
    function tell(id) { for (const fn of Array.from(listeners)) { try { fn(id); } catch (err) { console.error('[ai-marks]', err); } } }
    const count = (m) => { const all = Object.values(m.kinds); m.n = { added: all.filter((k) => k === 'added').length, changed: all.filter((k) => k === 'changed').length, removed: m.removed.length }; return m; };

    /**
     * New marks, laid together with those the dataset has: what was new stays new when it is changed again, and what was new and is gone
     * is nothing. @param {string} id @param {{by: 'elements'|'rows', kinds: Record<string, any>, cells?: Record<string, string[]>, columns?: string[], removed?: any[], before?: any}} fresh
     */
    function add(id, fresh) {
      const was = held.get(id); const m = /** @type {any} */ (was && was.by === fresh.by ? { by: was.by, kinds: Object.assign({}, was.kinds), cells: Object.assign({}, was.cells), columns: was.columns.slice(), removed: was.removed.slice(), before: was.before } : { by: fresh.by, kinds: {}, cells: {}, columns: [], removed: [], before: null });
      if (!m.before) m.before = fresh.before || null;
      for (const x of fresh.removed || []) { const key = String(x.id); if (m.kinds[key] !== 'added') m.removed.push(x); delete m.kinds[key]; delete m.cells[key]; }
      for (const [key, kind] of Object.entries(fresh.kinds)) if (m.kinds[key] !== 'added') m.kinds[key] = kind;
      for (const [key, cols] of Object.entries(fresh.cells || {})) m.cells[key] = Array.from(new Set((m.cells[key] || []).concat(cols)));
      m.columns = Array.from(new Set(m.columns.concat(fresh.columns || [])));
      m.seq = ++seq; held.set(id, count(m)); tell(id);
    }
    /** @param {string|null|undefined} id @returns {Marks|null} */
    const of = (id) => (id && held.get(id)) || null;
    /** What an AI has asked to do, while the person decides (ui/approve): drawn like the changes, but not made. @type {Map<string, any>} */ const asked = new Map();
    /**
     * @param {string} id @param {{by: 'elements'|'rows', kinds?: Record<string, any>, removed?: any[], bytes?: Uint8Array, shapes?: Array<{kind: string, geometry: any}>, cells?: any, columns?: string[], gone?: string[], samples?: any[]}|null} p a model's
     *   candidate file with its elements by kind, or the places on a map with theirs; null when it is decided
     */
    function propose(id, p) {
      if (!p) { if (asked.delete(id)) tell(id); return; }
      const m = Object.assign({ kinds: {}, removed: [], cells: {}, columns: [], proposed: true, seq: ++seq }, p);
      count(/** @type {any} */ (m)); for (const s of m.shapes || []) /** @type {any} */ (m).n[s.kind] += 1;
      asked.set(id, m); tell(id);
    }
    /** @param {string|null|undefined} id */
    const proposal = (id) => (id && asked.get(id)) || null;
    /** What a view draws: what is asked for, else what was done. @param {string|null|undefined} id @returns {any} */
    const showing = (id) => proposal(id) || of(id);
    /** @param {string} [id] without one, every dataset's */
    function clear(id) { for (const x of id ? [id] : Array.from(held.keys())) if (held.delete(x)) tell(x); }
    /** @param {(id: string) => void} fn */
    function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }
    return { add, of, propose, proposal, /** The datasets something is asked for in. */ proposals: () => Array.from(asked.keys()), showing, clear, subscribe, any: () => held.size > 0, ids: () => Array.from(held.keys()) };
  });
})();
