// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Storage places beyond the browser (F169 c, PLAN 15, F131 b): a folder on the computer where datasets live, each as its own
 * SQLite file (the same file the app keeps in IndexedDB, its original files inside it in `_files`), read and written there, so
 * that the folder can be opened again on another computer. A place is reached in one of two ways:
 *
 * - `fsa`: a folder the person picks with File System Access (Chromium); its directory handle is kept in IndexedDB settings and
 *   Chromium asks again for access after a reload, on the person's press (`ask`).
 * - `bridge`: the folder the local bridge was started with (tools/db_bridge.py --folder PATH; Firefox and wherever File System
 *   Access is missing). The page never names a path: it only lists, reads and writes file names at the folder's top level.
 *
 * - `file`: one SQLite file on the computer with all of the place's datasets in it (P-325, platform/storage/file-place), picked as
 *   the folder is (Chromium).
 *
 * Each place has its own trash, the folder's subfolder Papperskorg: a dataset removed there is moved into it and back, and only
 * what lies in it is ever removed for good. Nothing is fetched from the net; the bridge is reached at 127.0.0.1 with the consent
 * the bridge already has ('databases'). No secret is ever written to a place: a dataset's file holds no keys (api/secrets keeps
 * them).
 *
 * A third kind, `cde`, is an OpenCDE source pinned in Hantera (Fäst i Hantera, decision F177 a, PLAN 24 step 2): it holds no
 * dataset files of the app; its projects and documents are read from the server when the place is unfolded
 * (ui/datasets/server-place), never at start.
 *
 * The list of places is a setting (`places`); `known()` gives it at once after `load()`.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('platform/storage/places', ['platform/storage/idb', 'platform/capabilities', 'platform/storage/folder', 'platform/storage/file-place'], (idb, caps, folderStore, filePlace) => {
    const SETTING = 'places';
    const TRASH = 'Papperskorg';
    /** A dataset's file in a place: its name in words and its id, so that the file says what it is and stays unique. */
    const SUFFIX = '.dataspatium.sqlite';
    const FILE = /^(.*)__([A-Za-z0-9_-]+)\.dataspatium\.sqlite$/;
    let places = []; let loaded = false;
    const handles = new Map();
    const listeners = new Set();
    /** Stand-ins for tests: a directory handle per place id, and the bridge's call. */
    const stubs = { handles: new Map(), bridgeCall: null };

    const notify = () => { for (const fn of listeners) { try { fn(places.slice()); } catch (err) { console.error(err); } } };
    /** @param {(list: any[]) => void} fn */
    function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }
    /** The places, once loaded. @returns {Array<{id: string, kind: 'fsa'|'file'|'bridge'|'cde', name: string, connectorId?: string}>} */
    const known = () => places.slice();
    /** The folders on the computer among them: the places that hold the app's own dataset files. */
    const folders = () => places.filter((p) => p.kind !== 'cde');
    /** The servers pinned in Hantera: an OpenCDE source shown as a file tree, read when it is unfolded (ui/datasets/server-place). */
    const servers = () => places.filter((p) => p.kind === 'cde');
    async function load() {
      if (loaded) return known();
      try { const v = await idb.getSetting(SETTING, []); places = Array.isArray(v) ? v.filter((p) => p && p.id && (p.kind === 'fsa' || p.kind === 'file' || p.kind === 'bridge' || (p.kind === 'cde' && p.connectorId))) : []; keeper.seen(places); } catch (_e) { places = []; }
      loaded = true;
      notify();
      return known();
    }
    const keeper = idb.listKeeper(SETTING, (p) => String(p && p.id));
    async function store() { await keeper.save(places.map((p) => (p.kind === 'cde' ? { id: p.id, kind: p.kind, name: p.name, connectorId: p.connectorId } : { id: p.id, kind: p.kind, name: p.name }))).catch((err) => D.log('places', err)); notify(); }
    const get = (id) => places.find((p) => p.id === id) || null;
    const newId = () => 'pl_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

    // ---- what the browser offers ------------------------------------------------------------------------------------------
    /** File System Access (a folder picked in Chromium). */
    const fsaSupported = () => !!caps.fileSystemAccess;
    /** The bridge's call, when the bridge is connected (api/bridge). */
    function bridgeCall() {
      if (stubs.bridgeCall) return stubs.bridgeCall;
      if (!D.has('api/bridge')) return null;
      const b = D.require('api/bridge');
      return b.isConnected() ? (path, body) => b.call(path, body) : null;
    }
    /** The bridge's folder ({name, trash, maxMb}) when the bridge is connected and was started with --folder, else null. */
    async function bridgeFolder() {
      const call = bridgeCall();
      if (!call) return null;
      try { const info = await call('/', null); return info && info.folder ? info.folder : null; } catch (_e) { return null; }
    }
    /**
     * What can be added here: 'fsa', 'bridge' (connected and started with --folder), or neither with the reason, so that the
     * page offers only what works. @returns {Promise<{fsa: boolean, bridge: any, reason: string}>}
     */
    async function offers() {
      const fsa = fsaSupported();
      const bridge = await bridgeFolder();
      return { fsa, bridge, reason: fsa || bridge ? '' : bridgeCall() ? 'places.err.bridge.folder' : 'places.err.none' };
    }

    // ---- adding and removing places ----------------------------------------------------------------------------------------
    /** A folder picked by the person (File System Access; must run from the person's press). */
    async function addFsa() {
      if (!fsaSupported()) throw new Error(D.t('places.err.none'));
      const handle = await /** @type {any} */ (globalThis).showDirectoryPicker({ mode: 'readwrite', id: 'dataspatium-place' });
      return addWithHandle(handle);
    }
    /**
     * One SQLite file as a place: a new one, or one that is a place already, on another computer too. Another program's database is
     * refused (must run from the person's press). @param {boolean} fresh
     */
    async function addFile(fresh) {
      const w = /** @type {any} */ (globalThis);
      if (!fsaSupported() || typeof w.showSaveFilePicker !== 'function') throw new Error(D.t('places.file.err.none'));
      const types = [{ description: 'SQLite', accept: { 'application/vnd.sqlite3': ['.sqlite', '.sqlar', '.db'] } }];
      const handle = fresh ? await w.showSaveFilePicker({ id: 'dataspatium-place-file', suggestedName: D.t('places.file.name') + '.sqlite', types }) : (await w.showOpenFilePicker({ id: 'dataspatium-place-file', types }))[0];
      return addFileHandle(handle);
    }
    /** The file of a handle already in hand; one that is a place already gives that place. @param {any} handle */
    async function addFileHandle(handle) {
      await load();
      for (const p of places) if (p.kind === 'file') { const had = await handleOf(p); if (had && had.isSameEntry && await had.isSameEntry(handle).catch(() => false)) return p; }
      if ((await folderStore.permission(handle, true)) === 'denied') throw new Error(D.t('places.err.permission', { name: handle.name }));
      const probe = 'probe:' + newId();
      try { await filePlace.look(probe, handle); } finally { filePlace.drop(probe); }
      return addWithHandle(handle, String(handle.name || '').replace(/\.(sqlite3?|sqlar|db)$/i, '') || D.t('places.file.name'), 'file');
    }
    /** The place that a folder or file already is, one that another tab has added since the list was read among them (P-2090). @param {any} handle @param {string} kind */
    async function sameElsewhere(handle, kind) {
      if (!handle || typeof handle.isSameEntry !== 'function') return null;
      const kept = await idb.getSetting(SETTING, []).catch(() => []); const there = (Array.isArray(kept) ? kept : []).filter((p) => p && p.id && !get(p.id));
      for (const p of places.concat(there)) {
        if (p.kind !== kind) continue;
        const own = await handleOf(p);
        if (!own || typeof own.isSameEntry !== 'function' || !(await own.isSameEntry(handle).catch(() => false))) continue;
        if (!get(p.id)) { places.push(p); await store(); }
        return get(p.id);
      }
      return null;
    }
    /** A place for a handle already in hand (a test's stand-in, addFsa or addFile). @param {any} handle @param {string} [name] @param {'fsa'|'file'} [kind] */
    async function addWithHandle(handle, name, kind = 'fsa') {
      await load();
      const had = await sameElsewhere(handle, kind); if (had) return had;
      const place = { id: newId(), kind, name: String(name || (handle && handle.name) || 'Mapp') };
      handles.set(place.id, handle);
      try { await idb.setSetting('place:' + place.id + ':handle', handle); } catch (err) { D.log('places', 'handle not persisted', err); }
      places.push(place);
      await store();
      return place;
    }
    /** The bridge's folder as a place (the bridge started with --folder). */
    async function addBridge() {
      await load();
      const f = await bridgeFolder();
      if (!f) throw new Error(D.t('places.err.bridge.folder'));
      const had = places.find((p) => p.kind === 'bridge');
      if (had) return had;
      // There is one, so that two tabs that add it add the same (P-2090).
      const place = { id: 'pl_bridge', kind: /** @type {'bridge'} */ ('bridge'), name: String(f.name || 'Mapp') };
      places.push(place);
      await store();
      return place;
    }
    /**
     * Pin an OpenCDE source in Hantera (Fäst i Hantera): only the source's id and name are kept, never a token (api/secrets keeps
     * those); pinning one already pinned gives that place. @param {{id: string, name: string}} connector
     */
    async function pinServer(connector) {
      await load();
      const had = places.find((p) => p.kind === 'cde' && p.connectorId === connector.id);
      if (had) return had;
      // Its id is the source's, so that two tabs that pin it pin the same (P-2090).
      const place = { id: 'pl_cde_' + String(connector.id), kind: /** @type {'cde'} */ ('cde'), name: String(connector.name || 'OpenCDE'), connectorId: String(connector.id) };
      places.push(place);
      await store();
      return place;
    }
    /** The place of a pinned source, or null. @param {string} connectorId */
    const serverOf = (connectorId) => places.find((p) => p.kind === 'cde' && p.connectorId === connectorId) || null;
    /** Forget a place (its files stay in the folder; a pinned server is only unpinned). @param {string} id */
    async function forget(id) {
      places = places.filter((p) => p.id !== id);
      handles.delete(id); filePlace.drop(id);
      await idb.deleteSetting('place:' + id + ':handle').catch(() => {});
      await store();
    }

    // ---- the place's files -------------------------------------------------------------------------------------------------
    async function handleOf(place) {
      if (stubs.handles.has(place.id)) return stubs.handles.get(place.id);
      if (!handles.has(place.id)) handles.set(place.id, await idb.getSetting('place:' + place.id + ':handle', null).catch(() => null));
      return handles.get(place.id);
    }
    /**
     * Whether the place can be used now: 'granted', 'prompt' (Chromium asks again after a reload: `ask` from the person's press),
     * 'denied', or 'missing' (no handle, the bridge not connected or without its folder). @param {string} id @returns {Promise<string>}
     */
    async function state(id) {
      const place = get(id);
      if (!place) return 'missing';
      if (place.kind === 'bridge') return (await bridgeFolder()) ? 'granted' : 'missing';
      if (place.kind === 'cde') return 'server';
      const handle = await handleOf(place);
      if (!handle) return 'missing';
      return folderStore.permission(handle, false);
    }
    /** Ask for access again (Chromium, from the person's press). @param {string} id */
    async function ask(id) {
      const place = get(id);
      if (!place || (place.kind !== 'fsa' && place.kind !== 'file')) return state(id);
      return folderStore.permission(await handleOf(place), true);
    }
    /** The files of a place's top level (or of its trash), by name, with the time each was last written. @returns {Promise<Array<{name: string, size: number, modified: number}>>} */
    async function list(id, trash = false) {
      const place = need(id);
      if (place.kind === 'bridge') return ((await callBridge('/folder/list', { trash })).files || []).map((f) => ({ name: f.name, size: f.size, modified: Number(f.mtime) || 0 }));
      if (place.kind === 'file') return filePlace.list(id, await ready(place), trash);
      const root = await ready(place);
      const dir = trash ? await root.getDirectoryHandle(TRASH, { create: true }) : root;
      const out = [];
      for await (const [name, entry] of dir.entries()) {
        if (entry.kind !== 'file' || name.startsWith('.')) continue;
        const file = entry.getFile ? await entry.getFile() : null;
        out.push({ name, size: file ? file.size : 0, modified: file ? Number(file.lastModified) || 0 : 0 });
      }
      return out.sort((a, b) => a.name.localeCompare(b.name));
    }
    /** A file of a place. @returns {Promise<Uint8Array>} */
    async function read(id, name) {
      const place = need(id);
      check(name);
      if (place.kind === 'bridge') { const r = await callBridge('/folder/read', { name }); return Uint8Array.from(atob(r.bytes), (c) => c.charCodeAt(0)); }
      if (place.kind === 'file') return filePlace.read(id, await ready(place), name);
      return folderStore.readFile(await ready(place), name);
    }
    /**
     * A file of a place as it lies, or null when it is not there: `mark` tells it from what another computer writes in its place (its size
     * and time; '' when the time is not known, and then the content decides), and the bytes are read when they are asked for (P-2347).
     * @param {string} id @param {string} name @returns {Promise<{mark: string, modified: number, bytes: () => Promise<Uint8Array>}|null>}
     */
    async function stat(id, name) {
      const place = need(id);
      check(name);
      if (place.kind === 'file') return filePlace.stat(id, await ready(place), name);
      if (place.kind !== 'bridge') return folderStore.stat(await ready(place), name);
      const f = (await list(id)).find((x) => x.name === name);
      return f && f.size ? { mark: f.modified ? f.size + ':' + f.modified : '', modified: f.modified, bytes: () => read(id, name) } : null;
    }
    /**
     * Write a file of a place whole. `before` is given the file as it lies, as late as the place allows (for the bridge right before it is
     * asked to write), and what it throws gives up the write. Gives the new file's mark, '' when it is not known.
     * @param {string} id @param {string} name @param {Uint8Array|ArrayBuffer} data @param {{before?: (look: any) => Promise<void>}} [options] @returns {Promise<string>}
     */
    async function write(id, name, data, options = {}) {
      const place = need(id);
      const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
      check(name);
      if (place.kind === 'bridge') {
        const packed = b64(bytes);
        if (options.before) await options.before(await stat(id, name));
        await callBridge('/folder/write', { name, bytes: packed });
        const f = options.before ? (await list(id).catch(() => [])).find((x) => x.name === name) : null;
        return f && f.modified && f.size === bytes.byteLength ? f.size + ':' + f.modified : '';
      }
      if (place.kind === 'file') return filePlace.write(id, await ready(place), name, bytes, options.before);
      return folderStore.writeFile(await ready(place), name, bytes, options);
    }
    /** Move a file into the place's trash, or back with `back`. */
    async function trash(id, name, back = false) {
      const place = need(id);
      check(name);
      if (place.kind === 'bridge') { await callBridge(back ? '/folder/restore' : '/folder/trash', { name }); return; }
      if (place.kind === 'file') { await filePlace.trash(id, await ready(place), name, back); return; }
      const root = await ready(place);
      const bin = await root.getDirectoryHandle(TRASH, { create: true });
      const [from, to] = back ? [bin, root] : [root, bin];
      const fh = await from.getFileHandle(name);
      const bytes = new Uint8Array(await (await fh.getFile()).arrayBuffer());
      await folderStore.writeFile(to, name, bytes);
      await from.removeEntry(name);
    }
    /** Remove a file for good, only from the place's trash. */
    async function purge(id, name) {
      const place = need(id);
      check(name);
      if (place.kind === 'bridge') { await callBridge('/folder/purge', { name }); return; }
      if (place.kind === 'file') { await filePlace.purge(id, await ready(place), name); return; }
      const bin = await (await ready(place)).getDirectoryHandle(TRASH, { create: true });
      await bin.removeEntry(name);
    }

    // ---- helpers ----------------------------------------------------------------------------------------------------------
    function need(id) { const p = get(id); if (!p) throw new Error(D.t('places.err.gone')); if (p.kind === 'cde') throw new Error(D.t('places.err.server')); return p; }
    /** A file name only, never a path (the bridge refuses the rest too). */
    function check(name) { if (!/^[\w .()-]{1,160}$/.test(String(name)) || String(name).startsWith('.')) throw new Error(D.t('places.err.name')); }
    async function ready(place) {
      const handle = await handleOf(place);
      if (!handle) throw new Error(D.t('places.err.missing', { name: place.name }));
      const p = await folderStore.permission(handle, false);
      if (p !== 'granted') throw new Error(D.t('places.err.permission', { name: place.name }));
      return handle;
    }
    async function callBridge(path, body) {
      const call = bridgeCall();
      if (!call) throw new Error(D.t('places.err.bridge'));
      return call(path, body);
    }
    const b64 = D.require('platform/text').base64Of;
    /** A dataset's file name in a place. @param {{id: string, name: string}} meta */
    function fileNameFor(meta) {
      const words = String(meta.name || 'Datamängd').normalize('NFC').replace(/[^\w .()-]+/g, '_').replace(/^[.\s]+/, '').slice(0, 80).trim() || 'Datamängd';
      return `${words}__${meta.id}${SUFFIX}`;
    }
    /** The dataset id a file name in a place carries, or ''. */
    const idOf = (name) => { const m = FILE.exec(String(name)); return m ? m[2] : ''; };

    /** Tests: a directory handle for a place id and the bridge's call, or none of them with null. */
    function setStubs(o) {
      if (!o) { stubs.handles.clear(); stubs.bridgeCall = null; return; }
      if (o.handles) for (const [k, v] of Object.entries(o.handles)) stubs.handles.set(k, v);
      if (o.bridgeCall !== undefined) stubs.bridgeCall = o.bridgeCall;
    }
    /** Tests: forget the list kept in memory. */
    function reset() { for (const p of places) filePlace.drop(p.id); places = []; loaded = false; handles.clear(); }

    return { TRASH, SUFFIX, load, known, folders, servers, get, subscribe, offers, fsaSupported, addFsa, addFile, addFileHandle, addWithHandle, addBridge, pinServer, serverOf, forget, state, ask, list, read, stat, write, trash, purge, fileNameFor, idOf, setStubs, reset };
  });
})();
