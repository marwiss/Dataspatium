// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Files that wait in the browser's own storage until what follows is done with them (P-1928). Between the app and Dataspatium Mobil on
 * the same device (KPL-19, F505 a: on a phone the whole app reads the models on the server, and the mobile page collects on the site)
 * both pages share this origin's IndexedDB, so a file is put in a box here and taken out by the other page when it starts or when the
 * person asks: no network, no pairing. And what another device sent (`received`) lies here from before the sender hears that it came
 * until it is imported, so that a page closed in between loses nothing.
 *
 * A file leaves its box when the work with it has succeeded, never before. One page at a time has it: the page marks it with its own
 * name and holds a Web Lock of that name, which the browser lets go when the page is closed; then another page may take it up.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('platform/storage/handoff', ['platform/storage/idb'], (idb) => {
    /** The boxes: what the app gives Mobil (forms), what Mobil gives the app (the rows collected), and what came from another device. */
    const BOXES = ['mobile', 'app', 'received'];
    /** At most this many files wait between the app and Mobil; one more is refused, so that none goes unseen. */
    const MAX = 50;
    /** The files received that are remembered, so that one sent again is known. */
    const KNOWN = 'handoff.known'; const KNOWN_MAX = 1000;
    const listKey = (box) => 'handoff.' + box;
    const blobKey = (box, id) => 'handoff:' + box + ':' + id;
    const check = (box) => { if (!BOXES.includes(box)) throw new Error('handoff: unknown box ' + box); };
    const random = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
    const arrayOf = (v) => (Array.isArray(v) ? v : []);
    /** What the sender calls a file, with its contents: the same name on other contents is another file. */
    const idOf = (key, sha256) => key + '-' + String(sha256 || '').slice(0, 16);

    // ---- which page has a file ----
    const LOCK = 'dataspatium.handoff.'; const ME = random();
    /** The other pages of the browser are told that a box has changed, where the browser has channels between pages. */
    const CHANNEL = 'dataspatium.handoff';
    const channel = () => { try { return typeof BroadcastChannel === 'function' ? new BroadcastChannel(CHANNEL) : null; } catch (_err) { return null; } };
    function changed() { const c = channel(); if (c) { c.postMessage(1); c.close(); } }
    /** Told when a file has come to a box or left it, by any page. @param {() => void} fn @returns {() => void} stop */
    function watch(fn) { const c = channel(); if (!c) return () => {}; c.onmessage = () => fn(); return () => { c.onmessage = null; c.close(); }; }

    /** The files this page works with now, `box:id`. */
    const busy = new Set();
    /** @type {Promise<void>|null} */ let here = null;
    /** This page's lock, held for as long as the page is open. */
    function present() {
      if (!here) {
        here = new Promise((resolve) => {
          const locks = globalThis.navigator && navigator.locks; if (!locks) { resolve(); return; }
          locks.request(LOCK + ME, () => { resolve(); return new Promise(() => {}); }).catch((err) => { D.log('handoff', 'no lock', err); resolve(); });
        });
      }
      return here;
    }
    /** The pages that are open, or none where the browser has no locks. @returns {Promise<Set<string>>} */
    async function pages() {
      try { return new Set(((await navigator.locks.query()).held || []).map((x) => String(x.name || '')).filter((n) => n.startsWith(LOCK)).map((n) => n.slice(LOCK.length))); } catch (_err) { return new Set(); }
    }

    /**
     * What waits in a box, oldest first, without the bytes.
     * @param {string} box one of BOXES @returns {Promise<Array<{id: string, name: string, type: string, size: number, kind: string, label: string, at: string, tries?: number, why?: string}>>}
     */
    async function list(box) { check(box); return arrayOf(await idb.getSetting(listKey(box), [])); }
    /**
     * Put a file in a box; it is there when this has returned.
     * @param {string} box one of BOXES
     * @param {Blob} blob @param {string} name
     * @param {{kind?: string, label?: string, key?: string, sha256?: string, hold?: boolean, at?: string}} [options] kind as the devices' items
     *   (field-form, field); label for the person; `key` and `sha256` tell a file from another device, which is put here once; `hold`: this page works with it at once
     * @returns {Promise<string>} its id
     */
    async function put(box, blob, name, options = {}) {
      check(box);
      if (options.hold) await present();
      const id = options.key ? idOf(options.key, options.sha256) : random();
      await idb.saveBlob(blobKey(box, id), await blob.arrayBuffer());
      const item = { id, name: String(name || 'fil'), type: blob.type || 'application/octet-stream', size: blob.size, kind: options.kind || 'file', label: options.label || '', at: options.at || new Date().toISOString(), known: !!options.key, by: options.hold ? ME : '' };
      let full = false;
      if (options.hold) busy.add(box + ':' + id);
      try {
        await idb.changeSetting(listKey(box), [], (was) => {
          const items = arrayOf(was).filter((x) => x.id !== id);
          full = box !== 'received' && items.length >= MAX;
          return full ? was : items.concat([item]);
        });
      } catch (err) { busy.delete(box + ':' + id); throw err; }
      if (full) { busy.delete(box + ':' + id); await idb.deleteBlob(blobKey(box, id)); throw new Error(D.t('handoff.full', { n: String(MAX) })); }
      changed();
      return id;
    }
    /** The files of a box that no open page works with, now this page's; `settle` says how it went. @param {string} box @param {(item: any) => boolean} [want] only these */
    async function claim(box, want) {
      check(box);
      await present();
      const open = await pages(); const mine = /** @type {any[]} */ ([]);
      await idb.changeSetting(listKey(box), [], (was) => arrayOf(was).map((x) => {
        if (want && !want(x)) return x;
        if (x.by === ME ? busy.has(box + ':' + x.id) : x.by && open.has(x.by)) return x;
        const next = Object.assign({}, x, { by: ME }); mine.push(next); return next;
      }));
      for (const x of mine) busy.add(box + ':' + x.id);
      return mine;
    }
    /** The bytes of a file, or null when they are gone. @param {string} box @param {any} item @returns {Promise<Blob|null>} */
    async function blobOf(box, item) { const bytes = await idb.loadBlob(blobKey(box, item.id)); return bytes ? D.require('platform/turns').blob(bytes, item.type) : null; }
    /**
     * The work with files is over: done with (`ok`) they go, else they wait for another try, with why it did not go.
     * @param {string} box @param {string[]} ids @param {boolean} [ok] @param {string} [why]
     */
    async function settle(box, ids, ok = true, why = '') {
      check(box);
      if (!ids.length) return;
      if (ok) {
        // Remembered before it goes, so that a page closed in between does not take the same file again.
        const known = (await list(box)).filter((x) => x.known && ids.includes(x.id)).map((x) => x.id);
        if (known.length) await idb.changeSetting(KNOWN, [], (was) => arrayOf(was).filter((x) => !known.includes(x)).concat(known).slice(-KNOWN_MAX));
      }
      await idb.changeSetting(listKey(box), [], (was) => (ok ? arrayOf(was).filter((x) => !ids.includes(x.id)) : arrayOf(was).map((x) => (ids.includes(x.id) ? Object.assign({}, x, { by: '', tries: (x.tries || 0) + 1, why }) : x))));
      for (const id of ids) { busy.delete(box + ':' + id); if (ok) await idb.deleteBlob(blobKey(box, id)); }
      changed();
    }
    /** Take files away that the person wants no more; they are not remembered, so that one sent again is taken. @param {string} box @param {string[]} ids */
    async function drop(box, ids) {
      check(box);
      await idb.changeSetting(listKey(box), [], (was) => arrayOf(was).filter((x) => !ids.includes(x.id)));
      for (const id of ids) { busy.delete(box + ':' + id); await idb.deleteBlob(blobKey(box, id)); }
    }
    /** Whether a file from another device has come already, by the sender's key and its contents. @param {string} key @param {string} sha256 */
    async function knows(key, sha256) {
      const id = idOf(key, sha256);
      return (await list('received')).some((x) => x.id === id) || arrayOf(await idb.getSetting(KNOWN, [])).includes(id);
    }
    /**
     * Do something with every file in a box, oldest first; each goes when its work has succeeded and stays when it has not. The first
     * failure is thrown when all have been tried. @param {string} box @param {(file: {name: string, kind: string, label: string, blob: Blob}) => Promise<any>} work @param {(item: any) => boolean} [want] only these
     */
    async function each(box, work, want) {
      let failed = /** @type {any} */ (null);
      for (const it of await claim(box, want)) {
        try {
          const blob = await blobOf(box, it);
          if (blob) await work({ name: it.name, kind: it.kind, label: it.label, blob }); else D.log('handoff', 'the bytes are gone', it.id);
          await settle(box, [it.id]);
        } catch (err) { failed = failed || err; await settle(box, [it.id], false, String((err && err.message) || err)); }
      }
      if (failed) throw failed;
    }
    /** Empty a box. @param {string} box */
    async function clear(box) { await settle(box, (await list(box)).map((x) => x.id)); }
    /** How many files wait in a box. @param {string} box */
    async function count(box) { return (await list(box)).length; }

    return { watch, list, put, claim, blobOf, settle, drop, knows, each, clear, count, BOXES, MAX };
  });
})();
