// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What can be undone and done again, kept beside the dataset's file in the browser so that it is still there when the page has been
 * read in again (P-1248). The copies of the file lie one by one and are written once; the list of them is written after each save.
 * The list says which entry of the dataset's log it goes with, and is not used when something else has changed the content since.
 *
 * Never kept: a step that pseudonymises (its operation takes a salt), and what lies before it, since a copy from before pseudonymising is what the person
 * wanted rid of; and datasets that live in a folder, whose content is never written into the browser.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/undo-keep', ['data/datasets', 'platform/storage/idb'], (datasets, idb) => {
    /** What may stand in the log after the entry the list goes with: these leave the content as it was (plan_relink reads a plan's links out of its own text again). */
    const HARMLESS = ['meta', 'snapshot', 'comment', 'approval', 'control-plan', 'shared', 'validate', 'plan_relink'];

    const entriesFrom = async (handle, n) => { const r = await handle.engine.exec('select ts, action from _log order by rowid limit -1 offset ?', [Math.max(0, n - 1)]); return r[0] ? r[0].values : []; };
    /**
     * Which making of a model's tables its rows are numbered by (data/model rebuildTables): a step held as rows is laid back by their numbers, which are other rows' once the tables
     * have been made anew from the file. An entry from before 0.9.1 does not say, and is taken for one of another making. @param {any} engine @returns {Promise<string>}
     */
    async function madeOf(engine) { const [r] = await engine.exec("select value from _meta where key = 'tablesMade'"); return r && r.values.length ? String(r.values[0][0]) : ''; }
    async function markOf(handle) {
      const r = await handle.engine.exec('select count(*) from _log'); const n = Number(r[0].values[0][0]);
      const last = n ? (await entriesFrom(handle, n))[0] : null;
      return last ? { n, ts: String(last[0]), action: String(last[1]) } : null;
    }

    /** Whether nothing but harmless entries have come to the log since `mark`. @param {any} handle @param {{n: number, ts: string, action: string}} mark */
    async function fits(handle, mark) {
      const [at, ...later] = await entriesFrom(handle, mark.n);
      return !!at && String(at[0]) === mark.ts && String(at[1]) === mark.action && later.every((x) => HARMLESS.includes(String(x[1])));
    }

    /** The newest entries that may be kept: down to the first one that pseudonymises. @param {any[]} stack */
    const keepable = (stack) => { let from = stack.length; while (from > 0 && !stack[from - 1].secret) from -= 1; return stack.slice(from); };

    /**
     * Write the two lists of a dataset. @param {string} id @param {any[]} undo @param {any[]} redo oldest first
     * @returns {Promise<boolean>} false when the content has changed meanwhile (another save, and another call, follows)
     */
    async function keep(id, undo, redo, unchanged = () => true) {
      const meta = await datasets.get(id);
      if (!meta || meta.place) return true;
      const lists = [keepable(undo), keepable(redo)];
      if (!lists[0].length && !lists[1].length) { await idb.dropUndo(id); return true; }
      const mark = await markOf(await datasets.ensureOpen(id));
      if (!mark || !unchanged()) return false;
      const files = new Map();
      const plain = (e) => {
        const out = bare(e);
        if (isWhole(e)) { if (!e.file) e.file = Date.now().toString(36) + Math.random().toString(36).slice(2, 8); out.file = e.file; out.size = e.bytes ? e.bytes.byteLength : e.size; files.set(e.file, e.bytes || null); }
        return out;
      };
      const [u, r] = lists.map((l) => l.map(plain));
      await idb.putUndo(id, { mark, undo: u, redo: r }, files);
      for (const e of lists[0].concat(lists[1])) if (isWhole(e)) e.stored = true;
      return true;
    }
    /** An entry that stands for a copy of the file. @param {any} e */
    const isWhole = (e) => !e.inverse && !e.forward && !e.meta && !e.patch;
    /** @param {any} e @returns {any} */
    const bare = (e) => { const out = /** @type {any} */ ({ label: e.label }); for (const key of ['inverse', 'forward', 'source', 'meta', 'patch', 'made', 'unproved']) if (key in e) out[key] = e[key]; return out; };
    /**
     * The same two lists, to be written in one go with the content they belong to (data/datasets withUndo). @param {string} id @param {any[]} undo @param {any[]} redo
     * @param {() => boolean} unchanged @returns {Promise<any>} null when there are none, a copy of the file is not written yet, or the content has changed: then `keep` does it
     */
    async function listOf(id, undo, redo, unchanged) {
      const [u, r] = [keepable(undo), keepable(redo)]; const all = u.concat(r);
      if (!all.length || all.some((e) => isWhole(e) && e.bytes && !e.stored)) return null;
      const mark = await markOf(await datasets.ensureOpen(id)); if (!mark || !unchanged()) return null;
      const plain = (/** @type {any} */ e) => (isWhole(e) ? Object.assign(bare(e), { file: e.file, size: e.bytes ? e.bytes.byteLength : e.size }) : bare(e));
      return { mark, undo: u.map(plain), redo: r.map(plain) };
    }

    /** The two lists kept for a dataset, empty when there are none or they no longer fit the content. @param {string} id @returns {Promise<{undo: any[], redo: any[], mark?: any}>} */
    async function read(id) {
      const none = { undo: [], redo: [] };
      const kept = await idb.getUndo(id);
      if (!kept || !kept.mark) return none;
      const meta = await datasets.get(id);
      if (!meta || meta.place) return none;
      if (!(await fits(await datasets.ensureOpen(id), kept.mark))) return none;
      return { undo: kept.undo || [], redo: kept.redo || [], mark: kept.mark };
    }

    /** The copy an entry stands for: held here, or read from where it is kept. @param {string} id @param {any} entry @returns {Promise<ArrayBuffer>} */
    async function bytesOf(id, entry) {
      const bytes = entry.bytes || await idb.undoFile(id, entry.file);
      if (!bytes) throw new Error(D.t('recipe.err.undo.file'));
      return bytes;
    }
    return { keep, listOf, read, bytesOf, markOf, fits, madeOf };
  });
})();
