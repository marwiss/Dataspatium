// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What an AI has just changed, dataset by dataset, for the views to mark (P-2840): new, changed and removed objects in 3D and the plan,
 * rows and cells in the table, places on the map. Several commands in a row are one set of marks. They stay until the person takes them
 * away, changes the dataset or has sent it, also when the app is opened again (P-3054): what a command did is kept beside the settings.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/ai-marks', [], () => {
    /**
     * `kinds` by the element's STEP id (a model) or the row's rowid (anything else); `cells` the columns changed in a row; `columns` the
     * new ones; `removed` what is gone, with its place in WGS 84 where it had one; `before` the model's file from before the change.
     * @typedef {{by: 'elements'|'rows', kinds: Record<string, 'added'|'changed'>, cells: Record<string, string[]>, columns: string[], removed: any[], before: (() => Promise<Uint8Array|null>)|null, steps?: number, n: {added: number, changed: number, removed: number}, seq: number}} Marks
     */
    /** @type {Map<string, Marks>} */ const held = new Map();
    const listeners = new Set(); let seq = 0;
    function tell(id) { for (const fn of Array.from(listeners)) { try { fn(id); } catch (err) { console.error('[ai-marks]', err); } } }
    const count = (m) => { const all = Object.values(m.kinds); m.n = { added: all.filter((k) => k === 'added').length, changed: all.filter((k) => k === 'changed').length, removed: m.removed.length }; return m; };

    /** Where the marks are kept, and the most things kept for a dataset. */
    const PREFIX = 'aimarks:'; const MOST = 20000; let keeping = Promise.resolve();
    /** @param {string} id */
    function keep(id) {
      const m = held.get(id); const small = m && m.steps !== undefined && Object.keys(m.kinds).length + m.removed.length <= MOST; const { before: _file, seq: _seq, ...rest } = /** @type {any} */ (m || {});
      keeping = keeping.then(() => { const idb = D.require('platform/storage/idb'); return small ? idb.setSetting(PREFIX + id, rest) : idb.deleteSetting(PREFIX + id); }).catch((err) => D.log('ai-marks', 'the marks were not kept', err));
      return keeping;
    }
    /**
     * The marks kept when the app was open last, for the datasets that are there still. @param {(id: string) => Promise<boolean>} there @returns {Promise<number>} how many datasets
     */
    async function restore(there) {
      const idb = D.require('platform/storage/idb'); let n = 0;
      for (const r of await idb.listSettings(PREFIX)) {
        const id = String(r.key).slice(PREFIX.length); if (held.has(id)) continue;
        if (!(await there(id).catch(() => false))) { await idb.deleteSetting(r.key); continue; }
        const steps = Number(r.value.steps) || 0; const file = () => D.ensure(['flows'], () => D.require('data/ai-changes').fileBefore(id, (held.get(id) || { steps }).steps || steps));
        held.set(id, count(Object.assign({}, r.value, { before: r.value.by === 'elements' && r.value.removed.length && steps ? file : null, seq: ++seq }))); n++; tell(id);
      }
      return n;
    }

    /**
     * New marks, laid together with those the dataset has: what was new stays new when it is changed again, and what was new and is gone
     * is nothing. @param {string} id @param {{by: 'elements'|'rows', kinds: Record<string, any>, cells?: Record<string, string[]>, columns?: string[], removed?: any[], before?: any, steps?: number}} fresh `steps`: how many copies of the file the dataset's steps have left (none for those taken back without one); without it they are only shown
     */
    function add(id, fresh) {
      const was = held.get(id); const m = /** @type {any} */ (was && was.by === fresh.by ? { by: was.by, kinds: Object.assign({}, was.kinds), cells: Object.assign({}, was.cells), columns: was.columns.slice(), removed: was.removed.slice(), before: was.before } : { by: fresh.by, kinds: {}, cells: {}, columns: [], removed: [], before: null });
      if (!m.before) m.before = fresh.before || null;
      for (const x of fresh.removed || []) { const key = String(x.id); if (m.kinds[key] !== 'added') m.removed.push(x); delete m.kinds[key]; delete m.cells[key]; }
      for (const [key, kind] of Object.entries(fresh.kinds)) if (m.kinds[key] !== 'added') m.kinds[key] = kind;
      for (const [key, cols] of Object.entries(fresh.cells || {})) m.cells[key] = Array.from(new Set((m.cells[key] || []).concat(cols)));
      m.columns = Array.from(new Set(m.columns.concat(fresh.columns || [])));
      if (fresh.steps !== undefined || (was && was.steps !== undefined)) m.steps = ((was && was.steps) || 0) + (fresh.steps || 0); m.seq = ++seq; held.set(id, count(m)); void keep(id); tell(id);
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
    function clear(id) { for (const x of id ? [id] : Array.from(held.keys())) if (held.delete(x)) { void keep(x); tell(x); } }
    /** @param {(id: string) => void} fn */
    function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }
    return { add, of, restore, /** The marks as when the app has just been opened (tests). */ forget: async () => { await keeping; held.clear(); }, propose, proposal, /** The datasets something is asked for in. */ proposals: () => Array.from(asked.keys()), showing, clear, subscribe, any: () => held.size > 0, ids: () => Array.from(held.keys()) };
  });
})();
