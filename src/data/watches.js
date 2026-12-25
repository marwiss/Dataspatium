// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Watches: for a dataset with a source that can be read again (a saved fetch, a table through the database bridge, a
 * linked file), the app checks when asked, or at start if the user wants that, whether the source has changed. It reads
 * the source and compares a fingerprint of its rows with the one from the last time the dataset was updated, so a
 * reordered answer is not news and the summary can say how many rows came and went. The dataset itself changes only
 * when the user updates it. Nothing happens in the background: no check without the app open, and a check at start
 * never asks for anything, it skips what has no consent or permission yet. An API answer in one page is asked for again with its
 * ETag or Last-Modified (If-None-Match, If-Modified-Since), so a server that answers 304 is not read in full (IB-12).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/watches', ['platform/storage/idb', 'platform/consent', 'data/datasets', 'api/connectors', 'data/linked'], (idb, consent, datasets, connectors, linked) => {
    const PREFIX = 'watch:';
    /** api/runner, with the group 'families' (src/boot.js) loaded the first time a source is read: the start has the watches without it. */
    const runnerOf = () => D.ensure(['families'], () => D.require('api/runner'));
    const ON_START = 'watch.onStart';
    const listeners = new Set();
    const notify = (type, payload) => { for (const fn of Array.from(listeners)) { try { fn(type, payload); } catch (err) { console.error('[watches] listener failed', err); } } };
    /** @param {(type: 'changed', payload: any) => void} fn */
    function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }
    const pause = () => new Promise((r) => setTimeout(r, 0));

    /** True when a dataset's source can be read again. */
    function watchable(meta) {
      const s = meta && meta.source;
      return !!(s && (s.kind === 'api' || s.kind === 'bridge' || (s.kind === 'file' && s.linked)));
    }
    async function list() { return (await idb.listSettings(PREFIX)).map((r) => r.value); }
    async function get(id) { return idb.getSetting(PREFIX + id, null); }
    /** What tells one watching from the next, and one fetch of the dataset from another: a check begun under the one before is not kept. */
    const newMark = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    /**
     * What a check found, unless the watch was turned off, turned on anew or moved on by an update while it waited for the source, or the
     * dataset is gone. @param {any} rec @returns {Promise<any>} the watch as it is, null when there is none
     */
    async function store(rec) {
      const gone = !(await datasets.get(rec.datasetId)); let now = null; let kept = false;
      await idb.changeSetting(PREFIX + rec.datasetId, null, (was) => {
        now = gone ? null : was; if (gone) return null;
        if (!was || was.mark !== rec.mark) return undefined;
        now = rec; kept = true; return rec;
      });
      if (kept || gone) notify('changed', gone ? { datasetId: rec.datasetId, removed: true } : rec);
      return now;
    }

    function hashText(text) {
      let h = 0x811c9dc5;
      for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193); }
      return h | 0;
    }
    /**
     * A fingerprint of a table: its columns and the sorted hashes of its rows, so that row order does not count.
     * Done in portions, so the page stays responsive on large answers.
     * @param {{columns: string[], rows: any[][]}} table
     */
    async function fingerprint(table) {
      const hashes = new Int32Array(table.rows.length);
      for (let i = 0; i < table.rows.length; i++) {
        hashes[i] = hashText(JSON.stringify(table.rows[i]));
        if (i && i % 5000 === 0) await pause();
      }
      hashes.sort();
      return { rows: table.rows.length, columns: table.columns.slice(), hashes };
    }
    /** How one fingerprint differs from another. A changed row counts as one gone and one new. */
    function difference(before, after) {
      let i = 0; let j = 0; let added = 0; let removed = 0;
      const a = before.hashes; const b = after.hashes;
      while (i < a.length && j < b.length) {
        if (a[i] === b[j]) { i++; j++; } else if (a[i] < b[j]) { removed++; i++; } else { added++; j++; }
      }
      removed += a.length - i; added += b.length - j;
      const columnsAdded = after.columns.filter((c) => !before.columns.includes(c));
      const columnsRemoved = before.columns.filter((c) => !after.columns.includes(c));
      return { rowsBefore: before.rows, rowsNow: after.rows, added, removed, columnsAdded, columnsRemoved, same: !added && !removed && !columnsAdded.length && !columnsRemoved.length };
    }

    /**
     * Reads the source of a dataset as a table, without touching the dataset; `ask: false` goes along to whatever it fetches, and
     * `validators` (an API's ETag or Last-Modified from last time) let an unchanged answer come back as `{notModified: true}`.
     */
    async function readSource(meta, options = {}) {
      const read = options.fetch || (await runnerOf()).refetch;
      return read(meta.source, { datasetId: meta.id, signal: options.signal, ask: options.ask, validators: options.validators || null });
    }
    /**
     * Reads an API source asking the server first whether it has changed (IB-12): with the ETag or date from last time, a 304 is
     * the answer "same" without the rows. A server that refuses the question across origins (the header needs a preflight it does
     * not allow) is asked plainly from then on (`conditional: false`).
     */
    async function readWatched(rec, meta, options) {
      const ask = meta.source.kind === 'api' && rec.validators && rec.conditional !== false;
      if (!ask) return readSource(meta, options);
      try { return await readSource(meta, Object.assign({}, options, { validators: rec.validators })); } catch (err) {
        if (options.signal && options.signal.aborted) throw err;
        const plain = await readSource(meta, options);
        rec.conditional = false;
        return plain;
      }
    }
    /** What a table says about asking again: its validators when it came in one page, else none. */
    const validatorsOf = (table) => (table && table.meta && table.meta.validators) || null;
    /**
     * Starts or stops watching a dataset. Starting reads the source once, which also shows whether it has already moved
     * on since the dataset was fetched.
     * @param {string} id @param {boolean} on @param {{fetch?: Function}} [options]
     */
    async function setWatched(id, on, options = {}) {
      if (!on) { await idb.deleteSetting(PREFIX + id); notify('changed', { datasetId: id, removed: true }); return null; }
      const meta = await datasets.get(id);
      if (!watchable(meta)) throw new Error(D.t('watch.err.source'));
      const rec = { datasetId: id, baseline: null, state: 'unknown', summary: null, error: '', lastCheck: null, validators: null, how: '', mark: newMark() };
      await idb.setSetting(PREFIX + id, rec); notify('changed', rec);
      return check(id, Object.assign({}, options, { first: true }));
    }

    /**
     * Checks one watched dataset.
     * @param {string} id @param {{fetch?: Function, signal?: AbortSignal, first?: boolean, ask?: boolean}} [options] `ask: false` (the
     *   check at start): the read asks for nothing, so only consents kept for good and a file permission still held let it through
     * @returns {Promise<any>} the watch with state same, new, unknown or error; null when it is not watched (any more)
     */
    async function check(id, options = {}) {
      const rec = await get(id);
      if (!rec) return null;
      const meta = await datasets.get(id);
      if (!meta) { await idb.deleteSetting(PREFIX + id); notify('changed', { datasetId: id, removed: true }); return null; }
      rec.lastCheck = new Date().toISOString();
      rec.error = '';
      try {
        if (meta.source.kind === 'file') {
          const changed = await linked.changed(id);
          if (changed === null) { rec.state = 'unknown'; rec.summary = null; return store(rec); }
          if (!changed) { rec.state = 'same'; rec.summary = null; if (!rec.baseline) rec.baseline = await fingerprint(await readSource(meta, options)); return store(rec); }
        }
        const read = await readWatched(rec, meta, options);
        // 304: the source is as at the last look, so what that look found still holds, new rows waiting or none.
        if (read && read.notModified && rec.baseline && (rec.state === 'same' || rec.state === 'new')) { rec.how = 'server'; return store(rec); }
        rec.how = 'rows';
        if (meta.source.kind === 'api' && read && !read.notModified) rec.validators = validatorsOf(read);
        const now = await fingerprint(read && read.notModified ? await readSource(meta, options) : read);
        if (!rec.baseline) {
          // The first look: the fingerprint of what the dataset was made from is gone, but the row count was noted.
          rec.baseline = now;
          const known = meta.source.rows;
          if (typeof known === 'number' && known !== now.rows) { rec.state = 'new'; rec.summary = { rowsBefore: known, rowsNow: now.rows, added: Math.max(0, now.rows - known), removed: Math.max(0, known - now.rows), columnsAdded: [], columnsRemoved: [] }; }
          else if (meta.source.kind === 'file') { rec.state = 'new'; rec.summary = { rowsBefore: meta.rowCount || 0, rowsNow: now.rows, added: 0, removed: 0, columnsAdded: [], columnsRemoved: [] }; }
          else { rec.state = 'same'; rec.summary = null; }
          return store(rec);
        }
        const diff = difference(rec.baseline, now);
        if (diff.same) { rec.state = 'same'; rec.summary = null; } else { rec.state = 'new'; rec.summary = diff; }
        return store(rec);
      } catch (err) {
        rec.state = 'error'; rec.summary = null; rec.error = String((err && err.message) || err);
        return store(rec);
      }
    }
    /**
     * Checks every watched dataset in turn.
     * @param {{fetch?: Function, signal?: AbortSignal, onProgress?: Function}} [options]
     */
    async function checkAll(options = {}) {
      const out = [];
      const all = await list();
      for (const rec of all) {
        if (options.signal && options.signal.aborted) break;
        out.push(await check(rec.datasetId, options));
        if (options.onProgress) options.onProgress({ done: out.length, total: all.length });
      }
      return out.filter(Boolean);
    }
    async function checksOnStart() { return !!(await idb.getSetting(ON_START, false)); }
    async function setChecksOnStart(on) { await idb.setSetting(ON_START, !!on); notify('changed', {}); }
    let startDone = false;
    /**
     * The check at start, when the user has asked for it. It never asks for anything: every read carries `ask: false` down to
     * the consent and the file permission, API sources need their consent given already, linked files need their permission
     * still valid (see check), and the local bridge and OpenCDE sources are left out, since they are connected and signed in by hand.
     * @param {{force?: boolean, fetch?: Function}} [options]
     */
    async function checkOnStart(options = {}) {
      if (startDone && !options.force) return [];
      startDone = true;
      if (!(await checksOnStart())) return [];
      const allowed = (await consent.state('api')) === 'granted';
      const out = [];
      for (const rec of await list()) {
        const meta = await datasets.get(rec.datasetId);
        if (!meta || !meta.source) continue;
        if (meta.source.kind === 'bridge' || (meta.source.kind === 'api' && !allowed)) continue;
        // A source the tier hides is not contacted (api/runner refuses it); an OpenCDE source needs the user's sign-in and the
        // consent for OpenCDE servers, which start never asks for.
        if (await connectors.hidden(meta.source)) continue;
        if (meta.source.family === 'opencde') {
          const c = await connectors.get(meta.source.connectorId);
          if (!c || (await consent.state('opencde')) !== 'granted') continue;
          if (!(await D.ensure(['cde'], () => D.require('api/families/opencde').signedIn(c)))) continue;
        }
        out.push(await check(rec.datasetId, Object.assign({}, options, { ask: false })));
      }
      return out.filter(Boolean);
    }
    /** Watches where new data waits. */
    async function pending() { return (await list()).filter((r) => r.state === 'new'); }
    /** Fetches the dataset again (with its recipe replayed); the fingerprint follows through onFetched below. */
    async function update(id, options = {}) { return (await runnerOf()).refreshDataset(id, options); }

    // Whenever a dataset is updated from its source, by anyone, what it was made from is what the next check compares with.
    connectors.onFetched(async (id, table) => {
      if (!(await get(id))) return;
      const baseline = await fingerprint(table);
      const rec = await idb.changeSetting(PREFIX + id, null, (was) => (was ? Object.assign(was, { baseline, validators: validatorsOf(table), state: 'same', summary: null, error: '', lastCheck: new Date().toISOString(), mark: newMark() }) : undefined));
      if (rec) notify('changed', rec);
    });

    return { watchable, list, get, setWatched, check, checkAll, checksOnStart, setChecksOnStart, checkOnStart, pending, update, fingerprint, difference, subscribe };
  });
})();
