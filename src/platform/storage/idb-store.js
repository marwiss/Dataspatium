// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Workspace storage in IndexedDB (via Dexie). Holds dataset metadata, dataset files (SQLite bytes,
 * stored in 8 MB chunks) and settings. IndexedDB is the only storage that works and persists under
 * file:// in both Edge and Firefox; the data lives in this browser profile only, so the app offers
 * ZIP backups (see zip-bundle.js) and, later, a portable folder in Chromium.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('platform/storage/idb', ['platform/turns', 'data/ifc-names'], (turns, ifcNames) => {
    const DB_NAME = 'dataspatium';
    // Writing one chunk clones it on the main thread; 1 MB keeps each write well under 50 ms also on a busy machine (LD-84). Reading
    // concatenates by index, so files saved with other chunk sizes still load.
    const CHUNK = 1024 * 1024;
    /** @type {any} */
    let db = null;
    let opening = null;

    async function open() {
      if (db) return db;
      if (!opening) {
        opening = (async () => {
          await D.assets.loadVendorScript('vendor/dexie/dexie.min.js');
          const Dexie = /** @type {any} */ (globalThis).Dexie;
          const instance = new Dexie(DB_NAME);
          instance.version(1).stores({ datasets: 'id, name, updatedAt', blobs: 'key, parent', settings: 'key' });
          instance.version(2).stores({ datasets: 'id, name, updatedAt', blobs: 'key, parent', settings: 'key', scripts: 'id, name, language, updatedAt' });
          instance.version(3).stores({ datasets: 'id, name, updatedAt', blobs: 'key, parent', settings: 'key', scripts: 'id, name, language, updatedAt', charts: 'id, name, kind, datasetId, updatedAt' });
          instance.version(4).stores({ datasets: 'id, name, updatedAt', blobs: 'key, parent', settings: 'key', scripts: 'id, name, language, updatedAt', charts: 'id, name, kind, datasetId, updatedAt', documents: 'id, name, updatedAt' });
          instance.version(5).stores({ datasets: 'id, name, updatedAt', blobs: 'key, parent', settings: 'key', scripts: 'id, name, language, updatedAt', charts: 'id, name, kind, datasetId, updatedAt', documents: 'id, name, updatedAt', dashboards: 'id, name, updatedAt' });
          instance.version(6).stores({ datasets: 'id, name, updatedAt', blobs: 'key, parent', settings: 'key', scripts: 'id, name, language, updatedAt', charts: 'id, name, kind, datasetId, updatedAt', documents: 'id, name, updatedAt', dashboards: 'id, name, updatedAt', notebooks: 'id, name, datasetId, updatedAt' });
          // 2.0: datasets get a folder index (Hantera's tree) and Söka's saved lists get a store.
          instance.version(7).stores({ datasets: 'id, name, updatedAt, folder', blobs: 'key, parent', settings: 'key', scripts: 'id, name, language, updatedAt', charts: 'id, name, kind, datasetId, updatedAt', documents: 'id, name, updatedAt', dashboards: 'id, name, updatedAt', notebooks: 'id, name, datasetId, updatedAt', lists: 'id, name, datasetId, updatedAt' });
          await instance.open();
          db = instance;
          return instance;
        })();
      }
      return opening;
    }

    // ---- dataset metadata ----
    async function listDatasets() { const d = await open(); return ifcNames.rightIn(await d.datasets.orderBy('updatedAt').reverse().toArray()); }
    async function getDataset(id) { const d = await open(); return ifcNames.rightIn(await d.datasets.get(id)); }
    /**
     * Which saving of a dataset a record tells of: `rev` is new at every write of the file, also one that keeps `updatedAt` (a viewing aid,
     * an approval), and `updatedAt` tells of a tab with an older version of the app. @param {any} record @returns {string}
     */
    const stampOf = (record) => String(record.updatedAt || '') + '|' + String(record.rev || '');
    /** Another tab has written the dataset since the one who writes read it. */
    const changed = () => Object.assign(new Error('the dataset has been saved in another tab'), { code: 'changed' });
    async function putDataset(meta) { const d = await open(); await d.datasets.put(meta); return meta; }
    async function deleteDataset(id) {
      const d = await open();
      await d.transaction('rw', d.datasets, d.blobs, d.lists, d.settings, async () => {
        await d.datasets.delete(id);
        await d.settings.delete(DRAFTS + id);
        await d.settings.delete(REVIEW + id);
        await clearBlob(d, 'ds:' + id);
        await d.blobs.where('parent').equals(stepsOf(id)).delete();
        // Its versions (ds:<id>:v<n>) go with it: removed for good is removed from the browser's database.
        await d.blobs.where('parent').startsWith('ds:' + id + ':v').delete();
        // And what its clash checks found and approved (analysis/clash-review).
        await d.blobs.where('parent').equals('ds:' + id + ':clash').delete();
        await d.blobs.where('parent').startsWith(undoOf(id)).delete();
        await d.lists.where('datasetId').equals(id).delete();
      });
    }

    /** The versions kept in the browser of a dataset whose place was forgotten (HELD + id). */
    const HELD = 'heldVersions:';
    /**
     * Take a dataset out of the catalogue whose file lies elsewhere (a place that is forgotten). The versions kept here stay in
     * the browser's database, and their list (`held`) is there when the dataset is read in again. @param {string} id @param {any[]} held
     */
    async function forgetDataset(id, held) {
      if (!held.length) return deleteDataset(id);
      const d = await open();
      return d.transaction('rw', d.datasets, d.blobs, d.settings, async () => {
        await d.datasets.delete(id);
        await clearBlob(d, 'ds:' + id);
        await d.blobs.where('parent').startsWith(undoOf(id)).delete();
        await d.settings.put({ key: HELD + id, value: held });
      });
    }
    /** The list held for a dataset read in again. @param {string} id @returns {Promise<any[]>} */
    async function heldVersions(id) { const v = await getSetting(HELD + id, []); return Array.isArray(v) ? v : []; }
    async function dropHeld(id) { await deleteSetting(HELD + id); }

    // ---- large binaries, chunked ----
    // A file written in parts (saveParts) lies under a name of its own, `<parent>:g…`, and the row `<parent>:at` says which one holds.
    const partsOf = (parent) => parent + ':g'; const atOf = (parent) => parent + ':at';
    /** Everything a binary has, however it was written, but for the parts under `but`. @param {any} d @param {string} parent @param {string} [but] */
    async function clearBlob(d, parent, but) {
      await d.blobs.where('parent').equals(parent).delete();
      for (const name of await d.blobs.where('parent').startsWith(partsOf(parent)).uniqueKeys()) if (name !== but) await d.blobs.where('parent').equals(name).delete();
      await d.blobs.delete(atOf(parent));
    }
    const chunksIn = (buffer) => Math.max(1, Math.ceil(buffer.byteLength / CHUNK));
    /** A chunk of a file; `of` is there on one that lies under a name of its own, and says whose it is. @param {string} name @param {ArrayBuffer} buffer @param {number} n @param {string} [of] */
    const chunkOf = (name, buffer, n, of) => Object.assign({ key: `${name}:${n}`, parent: name, index: n, data: buffer.slice(n * CHUNK, Math.min((n + 1) * CHUNK, buffer.byteLength)) }, of ? { of } : {});

    /** The names being written in this tab. @type {Set<string>} */ const writing = new Set();
    const lockOf = (name) => 'dataspatium:part:' + name; const DAY = 86400000;
    const locks = () => { const l = navigator.locks; return l && typeof l.request === 'function' ? l : null; };
    /** The name is held while it is written, so that another tab sees that somebody is at it. @template T @param {string} name @param {() => Promise<T>} fn @returns {Promise<T>} */
    async function holding(name, fn) {
      writing.add(name);
      try { const l = locks(); return await (l ? l.request(lockOf(name), fn) : fn()); } finally { writing.delete(name); }
    }
    /** Whether nobody writes under a name any more; without the browser's locks it has to be a day old. @param {string} name @returns {Promise<boolean>} */
    async function abandoned(name) {
      if (writing.has(name)) return false;
      const l = locks();
      if (l) return l.request(lockOf(name), { ifAvailable: true }, async (/** @type {any} */ lock) => !!lock);
      return !(Date.now() - parseInt(name.slice(name.lastIndexOf(':g') + 2).slice(0, 8), 36) < DAY);
    }
    /** Take away what is left of a writing that was cut off. The name that holds is looked up in the same go. @param {any} d @param {string} parent @param {string} name */
    async function dropPart(d, parent, name) {
      if (!(await abandoned(name))) return;
      await d.transaction('rw', d.blobs, async () => {
        const at = await d.blobs.get(atOf(parent));
        if (!at || at.data !== name) await d.blobs.where('parent').equals(name).delete();
      });
    }
    /**
     * What tabs that went away in the middle of a writing left, of any binary: a file that was never finished may belong to a dataset
     * that nobody knows of. Only rows that say whose part they are count, whatever a name looks like. @returns {Promise<void>}
     */
    async function tidy() {
      const d = await open();
      for (const name of await d.blobs.orderBy('parent').uniqueKeys()) {
        if (!/:g[0-9a-z]{9,}$/.test(name) || writing.has(name)) continue;
        const at = await d.blobs.get(atOf(name.slice(0, name.lastIndexOf(':g'))));
        if (at && at.data === name) continue;
        const row = await d.blobs.where('parent').equals(name).first();
        if (row && row.of && name.startsWith(partsOf(row.of))) await dropPart(d, row.of, name);
      }
    }
    /** Once in each tab, before the first large file it writes. @type {Promise<void>|null} */
    let tidied = null;

    /**
     * Write a binary under a name of its own, a chunk at a time and each in a transaction of its own, so that others get their turn at the
     * database between two of them however slow the disk is. What was there holds until the last chunk is; then `take` puts the new one in
     * its place, in one go. Cut off anywhere before that, what was there still holds, and what was written is taken away.
     * @param {any} d @param {string} parent @param {ArrayBuffer} buffer
     * @param {{going?: () => boolean|Promise<boolean>, take: (name: string) => Promise<boolean>}} o going: asked before each chunk, false to stop
     * @returns {Promise<'held'|'stopped'|'lost'>} lost: `take` would not, or somebody took the chunks away meanwhile
     */
    async function inParts(d, parent, buffer, o) {
      const count = chunksIn(buffer); const name = partsOf(parent) + stamp(); const going = o.going || (() => true);
      return holding(name, async () => {
        let done = false;
        try {
          for (let n = 0; n < count; n++) { if (!(await going())) return 'stopped'; await d.blobs.put(chunkOf(name, buffer, n, parent)); }
          if (!(await going())) return 'stopped';
          done = await d.transaction('rw', d.datasets, d.blobs, async () => {
            if ((await d.blobs.where('parent').equals(name).count()) !== count || !(await o.take(name))) return false;
            await d.blobs.put({ key: atOf(parent), parent: atOf(parent), index: 0, data: name });
            return true;
          });
          return done ? 'held' : 'lost';
        } finally { if (!done) await d.blobs.where('parent').equals(name).delete(); }
      });
    }
    /**
     * Store a large binary as chunks: the browser clones what is written on the main thread, and one bulk write of a few hundred MB would
     * block the page for a second. One of a single chunk is written in one go, a larger one in parts (P-1424), and either way a reader
     * gets the old file or the new one. The last writer wins.
     * @param {string} parent @param {ArrayBuffer} buffer @param {{id: string, upTo: number, record?: any, was?: string, undo?: any}|null} [steps] the dataset whose steps the file has in it, taken away in the same go; `undo`: its list of what can be undone, written in it too
     * @param {() => boolean} [going] asked before each chunk of a file in parts, false to stop: what was there is left
     * With `steps.record` the dataset's record is written in the same go, and with `steps.was` (stampOf) nothing at all is written when the
     * record is another by now: the error's code is then 'changed' (P-2337).
     * @returns {Promise<number>} its size; 0 when it was stopped
     */
    async function saveBlob(parent, buffer, steps, going) {
      const d = await open();
      const count = chunksIn(buffer);
      const without = async () => {
        if (steps && steps.record) {
          const now = steps.was === undefined ? null : await d.datasets.get(steps.id);
          if (now && stampOf(now) !== steps.was) throw changed();
          await d.datasets.put(steps.record);
        }
        if (steps) await d.blobs.where('parent').equals(stepsOf(steps.id)).filter((x) => x.index <= steps.upTo).delete();
        if (steps && steps.undo) await d.blobs.put(undoRow(steps.id, steps.undo));
      };
      if (count > 1) {
        if (!tidied) tidied = tidy().catch((err) => D.log('idb', 'what was left of cut-off writings stays', err));
        await tidied;
        // Another writer of the same file, or a removal, takes the chunks away: once more, and at last in one go.
        for (let tries = 0; tries < 3; tries++) {
          const got = await inParts(d, parent, buffer, { going, take: async (name) => { await clearBlob(d, parent, name); await without(); return true; } });
          if (got !== 'lost') return got === 'held' ? buffer.byteLength : 0;
        }
      }
      await d.transaction('rw', d.datasets, d.blobs, async () => {
        await clearBlob(d, parent);
        for (let n = 0; n < count; n++) await d.blobs.put(chunkOf(parent, buffer, n));
        await without();
      });
      return buffer.byteLength;
    }
    /**
     * Write the file of a dataset that has steps beside it, in parts, so that a step can be kept meanwhile (P-1240), with the steps it has
     * in it taken away. The new file does not take its place when the last of those steps is another by now: somebody has written the whole
     * file meanwhile, or the dataset is gone. One writer at a time for a dataset.
     * @param {string} id @param {ArrayBuffer} buffer
     * @param {{step: {index: number, stamp?: string}, going: () => boolean|Promise<boolean>}} o step: the last step the file has in it, as
     *   steps() gives it; going: asked before each chunk, false to stop
     * @returns {Promise<boolean>} whether the new file holds
     */
    async function saveParts(id, buffer, o) {
      const d = await open(); const parent = 'ds:' + id;
      // What a tab that went away in the middle left.
      const held = await d.blobs.get(atOf(parent));
      for (const old of await d.blobs.where('parent').startsWith(partsOf(parent)).uniqueKeys()) if (!held || old !== held.data) await dropPart(d, parent, old);
      const got = await inParts(d, parent, buffer, { going: o.going, take: async () => {
        const last = await d.blobs.get(`${stepsOf(id)}:${o.step.index}`);
        if (!last || last.stamp !== o.step.stamp) return false;
        const before = await d.blobs.get(atOf(parent));
        await d.blobs.where('parent').equals(before ? before.data : parent).delete();
        await d.blobs.where('parent').equals(stepsOf(id)).filter((x) => x.index <= o.step.index).delete();
        await d.datasets.update(id, { byteSize: buffer.byteLength });
        return true;
      } });
      return got === 'held';
    }
    /** @returns {Promise<ArrayBuffer|null>} */
    async function loadBlob(parent) {
      for (let tries = 1; ; tries++) { const got = await readBlob(parent); if (got !== undefined) return got; if (tries === 3) return null; }
    }
    /** @returns {Promise<ArrayBuffer|null|undefined>} undefined when it was replaced or removed while it was read */
    async function readBlob(parent) {
      const d = await open();
      const keys = await d.transaction('r', d.blobs, async () => { const at = await d.blobs.get(atOf(parent)); return d.blobs.where('parent').equals(at ? at.data : parent).primaryKeys(); });
      if (!keys.length) return null;
      // One chunk at a time, so that reading a large file never holds the page for long.
      const chunks = [];
      // A chunk that is gone by the time it is read means the file was removed or replaced meanwhile: it is asked for again.
      for (const key of keys) { const c = await d.blobs.get(key); if (!c) return undefined; chunks.push(c); }
      chunks.sort((a, b) => a.index - b.index); marked(chunks[0].data, SEALED, OPEN);
      if (chunks.length === 1) return chunks[0].data;
      const total = chunks.reduce((s, c) => s + c.data.byteLength, 0);
      const out = new Uint8Array(total);
      let offset = 0;
      const pace = turns.pace();
      for (const c of chunks) { if (pace.due()) await pace.rest(); out.set(new Uint8Array(c.data), offset); offset += c.data.byteLength; }
      return out.buffer;
    }
    // ---- steps: what a dataset has got since its file was written (P-900) ----
    /** How a SQLite file begins, and how one does that must not be read without what stands beside it (P-3179): any other reader says that it is no database. */
    const OPEN = 'SQLite format 3\0'; const SEALED = 'Dataspatium +rad'; // 16 characters both
    /** Changes one beginning of a file for another. @param {ArrayBuffer} buffer @param {string} from @param {string} to @returns {boolean} whether it began so */
    function marked(buffer, from, to) {
      const b = new Uint8Array(buffer, 0, Math.min(16, buffer.byteLength)); if (b.length < 16 || String.fromCharCode(...b) !== from) return false;
      for (let i = 0; i < 16; i++) b[i] = to.charCodeAt(i); return true;
    }
    const stepsOf = (id) => 'ds:' + id + ':steps';
    /** What tells one writing from another. The numbers of the steps begin again when the file has them all. */
    const stamp = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
    /**
     * Write what has been done to a dataset since its file was, with its record, in one go. Nothing is written when the record is not the
     * one these steps go on from: another tab has saved since. @param {string} id @param {string} was its record's time before
     * @param {any} record @param {any[]} steps
     * @param {boolean} [seal] a version of the app from before 0.8.5 opens the file without these steps and would write over what they say: the file is
     *   marked so that it cannot open it at all until the steps are in it (sealed) @param {any} [undo] the list of what can be undone (putUndo), whose copies of the file are there already @returns {Promise<number>} the number of the last one, or 0
     */
    async function addSteps(id, was, record, steps, seal, undo) {
      const d = await open();
      return d.transaction('rw', d.datasets, d.blobs, async () => {
        const now = await d.datasets.get(id);
        if (!now || stampOf(now) !== was) return 0;
        let n = Math.max(0, ...(await d.blobs.where('parent').equals(stepsOf(id)).toArray()).map((x) => x.index));
        for (const data of steps) { n += 1; await d.blobs.put({ key: `${stepsOf(id)}:${n}`, parent: stepsOf(id), index: n, data, stamp: stamp() }); }
        if (seal && steps.length) { const at = await d.blobs.get(atOf('ds:' + id)); const first = await d.blobs.get(`${at ? at.data : 'ds:' + id}:0`); if (first && marked(first.data, OPEN, SEALED)) await d.blobs.put(first); }
        await d.datasets.put(record);
        if (undo) await d.blobs.put(undoRow(id, undo));
        return n;
      });
    }
    /** @param {string} id @returns {Promise<Array<{index: number, data: any, stamp?: string}>>} in the order they were done */
    async function steps(id) { const d = await open(); return (await d.blobs.where('parent').equals(stepsOf(id)).toArray()).sort((a, b) => a.index - b.index); }
    // ---- what can be undone and done again (data/undo-keep, P-1248) ----
    const undoOf = (id) => 'ds:' + id + ':undo'; const undoRow = (/** @type {string} */ id, /** @type {any} */ list) => ({ key: undoOf(id), parent: undoOf(id), index: 0, data: list });
    /**
     * Keep the list of what can be undone in a dataset, and the copies of its file that the list names: those not written before are
     * written, and those no longer named are taken away. @param {string} id @param {any} list @param {Map<string, ArrayBuffer|null>} files
     */
    async function putUndo(id, list, files) {
      const d = await open();
      // A large copy lies in parts under a name of its own: it is there when its row `:at` is, and is known by the name it was saved under.
      const there = new Set((await d.blobs.where('parent').startsWith(undoOf(id) + ':').uniqueKeys()).filter((p) => !/:g[0-9a-z]{9,}$/.test(p)).map((p) => p.replace(/:at$/, '')));
      const parent = (name) => `${undoOf(id)}:${name}`;
      for (const [name, bytes] of files) if (bytes && !there.has(parent(name))) await saveBlob(parent(name), bytes);
      await d.blobs.put(undoRow(id, list));
      for (const p of there) if (!Array.from(files.keys()).some((name) => parent(name) === p)) await deleteBlob(p);
    }
    /** @param {string} id @returns {Promise<any>} the list, or null */
    async function getUndo(id) { const d = await open(); const row = await d.blobs.get(undoOf(id)); return row ? ifcNames.rightIn(row.data) : null; }
    const undoFile = (id, name) => loadBlob(`${undoOf(id)}:${name}`);
    async function dropUndo(id) { const d = await open(); await d.blobs.where('parent').startsWith(undoOf(id)).delete(); }
    async function deleteBlob(parent) { const d = await open(); await d.transaction('rw', d.blobs, () => clearBlob(d, parent)); }

    // ---- saved scripts (R, SQL, ...) ----
    async function listScripts(language) {
      const d = await open();
      const all = ifcNames.rightIn(await d.scripts.orderBy('updatedAt').reverse().toArray());
      return language ? all.filter((s) => s.language === language) : all;
    }
    async function getScript(id) { const d = await open(); return ifcNames.rightIn(await d.scripts.get(id)); }
    async function putScript(script) { const d = await open(); await d.scripts.put(script); return script; }
    async function deleteScript(id) { const d = await open(); await d.scripts.delete(id); }

    // ---- saved charts (Vega-Lite, D3 templates, R scripts) ----
    async function listCharts(datasetId) {
      const d = await open();
      const all = ifcNames.rightIn(await d.charts.orderBy('updatedAt').reverse().toArray());
      return datasetId ? all.filter((c) => c.datasetId === datasetId) : all;
    }
    async function getChart(id) { const d = await open(); return ifcNames.rightIn(await d.charts.get(id)); }
    /**
     * Changes a saved record in one go: `change` gets the one there is, undefined for none, and gives the one to keep (P-2090).
     * @param {'charts'|'dashboards'} table @param {string} id @param {(was: any) => any} change @returns {Promise<any>} what is kept
     */
    async function changeRecord(table, id, change) {
      const d = await open();
      return d.transaction('rw', d[table], async () => { const next = change(ifcNames.rightIn(await d[table].get(id))); await d[table].put(next); return next; });
    }
    /** A list of things with ids as this page left it, with what another tab has added, changed or taken away. */
    function listsTogether(/** @type {any[]} */ was, /** @type {any[]} */ mine, /** @type {any[]} */ base, /** @type {(x: any) => string} */ idOf) {
      const by = (/** @type {any[]} */ list) => new Map(list.map((x) => [idOf(x), x])); const there = by(was); const before = by(base); const now = by(mine);
      const own = mine.map((x) => { const id = idOf(x); return JSON.stringify(before.get(id)) !== JSON.stringify(x) ? x : there.get(id); }).filter((x) => x !== undefined);
      return own.concat(was.filter((x) => !now.has(idOf(x)) && !before.has(idOf(x))));
    }
    /**
     * A record that two tabs have changed since they read it: each part as the one who changed it left it, this page's where both did.
     * @param {any} was the one kept now @param {any} mine this page's @param {any} base what this page read, null when it does not know
     * @param {Record<string, (x: any) => string>} [lists] the parts that are lists, with what tells their items apart @returns {any}
     */
    function together(was, mine, base, lists = {}) {
      if (!was || !base) return mine;
      const out = Object.assign({}, mine); const same = (/** @type {any} */ a, /** @type {any} */ b) => JSON.stringify(a) === JSON.stringify(b);
      for (const key of new Set([...Object.keys(was), ...Object.keys(mine)])) {
        if (same(mine[key], base[key])) { if (key in was) out[key] = was[key]; else delete out[key]; } else if (lists[key]) out[key] = listsTogether(was[key] || [], mine[key] || [], base[key] || [], lists[key]);
      }
      return out;
    }
    async function putChart(chart) { const d = await open(); await d.charts.put(chart); return chart; }
    async function deleteChart(id) { const d = await open(); await d.charts.delete(id); }
    async function listDashboards() { const d = await open(); return ifcNames.rightIn(await d.dashboards.orderBy('updatedAt').reverse().toArray()); }
    async function getDashboard(id) { const d = await open(); return ifcNames.rightIn(await d.dashboards.get(id)); }
    async function putDashboard(dash) { const d = await open(); await d.dashboards.put(dash); return dash; }
    async function deleteDashboard(id) { const d = await open(); await d.dashboards.delete(id); }
    async function listNotebooks() { const d = await open(); return ifcNames.rightIn(await d.notebooks.orderBy('updatedAt').reverse().toArray()); }
    async function getNotebook(id) { const d = await open(); return ifcNames.rightIn(await d.notebooks.get(id)); }
    async function putNotebook(nb) { const d = await open(); await d.notebooks.put(nb); return nb; }
    async function deleteNotebook(id) { const d = await open(); await d.notebooks.delete(id); }

    // ---- lists (Söka's saved selections) ----
    async function listLists() { const d = await open(); return ifcNames.rightIn(await d.lists.orderBy('updatedAt').reverse().toArray()); }
    async function getList(id) { const d = await open(); return ifcNames.rightIn(await d.lists.get(id)); }
    async function putList(rec) { const d = await open(); await d.lists.put(rec); return rec; }
    async function deleteList(id) { const d = await open(); await d.lists.delete(id); }

    // ---- document templates ----
    async function listDocuments() { const d = await open(); return ifcNames.rightIn(await d.documents.orderBy('updatedAt').reverse().toArray()); }
    async function getDocument(id) { const d = await open(); return ifcNames.rightIn(await d.documents.get(id)); }
    async function putDocument(doc) { const d = await open(); await d.documents.put(doc); return doc; }
    async function deleteDocument(id) { const d = await open(); await d.documents.delete(id); }

    // ---- settings ----
    async function getSetting(key, fallback) { const d = await open(); const row = await d.settings.get(key); return row ? ifcNames.rightIn(row.value) : fallback; }
    async function setSetting(key, value) { const d = await open(); await d.settings.put({ key, value }); }
    /**
     * Change a setting from what it is, in one transaction, so that two changes at the same time, in one page or two, never write over
     * each other. `change` gives the new value at once (nothing to wait for in it): null takes the setting away, undefined leaves it.
     * @param {string} key @param {any} fallback @param {(value: any) => any} change @returns {Promise<any>} what `change` gave
     */
    async function changeSetting(key, fallback, change) {
      const d = await open();
      return d.transaction('rw', d.settings, async () => {
        const row = await d.settings.get(key); const next = change(row ? ifcNames.rightIn(row.value) : fallback);
        if (next === null) await d.settings.delete(key); else if (next !== undefined) await d.settings.put({ key, value: next });
        return next;
      });
    }
    /**
     * Keeps a list that a page holds in memory: what is written is only what has changed in it since it was read or written last, so that
     * two tabs do not write over each other's (P-2077). The order is this page's, with the other's own after it.
     * @param {string} key the setting @param {(x: any) => string} [idOf] what tells its items apart, themselves by default
     */
    function listKeeper(key, idOf = String) {
      let known = new Map(); const marks = (/** @type {Iterable<any>} */ items) => new Map(Array.from(items, (x) => [idOf(x), JSON.stringify(x)]));
      return {
        /**
         * What was read into the page's list, beside what it has kept already: the person may have been quicker than the reading.
         * @param {Iterable<any>} items @param {boolean} [instead] the page's list is now this and nothing else
         */
        seen(items, instead = false) { known = new Map([...(instead ? [] : known), ...marks(items)]); },
        /** The list as the page has it now. @param {Iterable<any>} items @returns {Promise<any[]>} what is kept */
        save(items) {
          const mine = Array.from(items); const before = known; const now = marks(mine); known = now;
          return changeSetting(key, [], (was) => {
            const there = new Map((Array.isArray(was) ? was : []).map((x) => [idOf(x), x]));
            const own = mine.map((x) => { const id = idOf(x); return before.get(id) !== now.get(id) ? x : there.get(id); }).filter((x) => x !== undefined);
            return own.concat(Array.from(there).filter(([id]) => !now.has(id) && !before.has(id)).map(([, x]) => x));
          }).catch((err) => { if (known === now) known = before; throw err; });
        },
      };
    }
    async function deleteSetting(key) { const d = await open(); await d.settings.delete(key); }
    /** Settings whose key starts with a prefix: [{key, value}]. */
    async function listSettings(prefix) { const d = await open(); return d.settings.where('key').startsWith(prefix).toArray(); }

    // ---- drafts of a model's change sets (data/model-drafts), gone with the dataset ----
    const DRAFTS = 'modelDrafts:';
    /** What the review before sharing remembers of a dataset (data/review-memory), gone with it as well. */
    const REVIEW = 'reviewMemory:';
    /** @param {string} id the dataset @returns {Promise<any[]>} */
    async function getDrafts(id) { const list = await getSetting(DRAFTS + id, []); return Array.isArray(list) ? list : []; }
    /**
     * Change the drafts of a dataset in one transaction, so that two tabs never write over each other; none are written for a dataset
     * that is gone. @param {string} id @param {(list: any[]) => any[]} change @returns {Promise<boolean>} whether the dataset was there
     */
    async function changeDrafts(id, change) {
      const d = await open();
      return d.transaction('rw', d.datasets, d.settings, async () => {
        if (!(await d.datasets.where('id').equals(id).count())) return false;
        const row = await d.settings.get(DRAFTS + id);
        const next = change(row && Array.isArray(row.value) ? row.value : []);
        if (next.length) await d.settings.put({ key: DRAFTS + id, value: next }); else await d.settings.delete(DRAFTS + id);
        return true;
      });
    }

    // ---- quota ----
    async function estimate() { try { return await navigator.storage.estimate(); } catch (_e) { return null; } }
    async function persisted() { try { return navigator.storage.persisted ? await navigator.storage.persisted() : false; } catch (_e) { return false; } }
    async function requestPersist() { try { return navigator.storage.persist ? await navigator.storage.persist() : false; } catch (_e) { return false; } }

    /** Remove everything (used by tests and by "återställ arbetsytan"). */
    async function clearAll() { const d = await open(); await d.transaction('rw', d.datasets, d.blobs, d.settings, async () => { await d.datasets.clear(); await d.blobs.clear(); await d.settings.clear(); }); }

    return { REVIEW, open, listDatasets, getDataset, putDataset, deleteDataset, forgetDataset, heldVersions, dropHeld, saveBlob, saveParts, tidy, loadBlob, deleteBlob, putUndo, getUndo, undoFile, dropUndo, addSteps, steps, stepsOf, stamp, stampOf, changed, listScripts, getScript, putScript, deleteScript, listCharts, getChart, changeRecord, together, putChart, deleteChart, listDashboards, getDashboard, putDashboard, deleteDashboard, listNotebooks, getNotebook, putNotebook, deleteNotebook, listLists, getList, putList, deleteList, listDocuments, getDocument, putDocument, deleteDocument, getSetting, setSetting, changeSetting, listKeeper, deleteSetting, listSettings, getDrafts, changeDrafts, estimate, persisted, requestPersist, clearAll, CHUNK };
  });
})();
