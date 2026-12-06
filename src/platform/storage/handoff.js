// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Files handed between the app and Dataspatium Mobil on the same device (KPL-19, F505 a: on a phone the whole app reads the models on
 * the server, and the mobile page collects on the site). Both pages share this origin's IndexedDB, so a file is put in a box here and
 * taken out by the other page when it starts or when the person asks: no network, no pairing. A box holds the files in order and
 * gives each one once.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('platform/storage/handoff', ['platform/storage/idb'], (idb) => {
    /** The boxes: what the app gives Mobil (forms), and what Mobil gives the app (the rows collected). */
    const BOXES = ['mobile', 'app'];
    /** At most this many files wait in a box; the oldest go first when more come. */
    const MAX = 50;
    const listKey = (box) => 'handoff.' + box;
    const blobKey = (box, id) => 'handoff:' + box + ':' + id;
    const check = (box) => { if (!BOXES.includes(box)) throw new Error('handoff: unknown box ' + box); };

    /**
     * What waits in a box, oldest first, without the bytes.
     * @param {string} box 'mobile' or 'app' @returns {Promise<Array<{id: string, name: string, type: string, size: number, kind: string, label: string, at: string}>>}
     */
    async function list(box) {
      check(box);
      const items = await idb.getSetting(listKey(box), []);
      return Array.isArray(items) ? items : [];
    }
    /**
     * Put a file in a box for the other page.
     * @param {string} box 'mobile' or 'app'
     * @param {Blob} blob @param {string} name
     * @param {{kind?: string, label?: string}} [options] kind as the devices' items (field-form, field); label for the person
     */
    async function put(box, blob, name, options = {}) {
      check(box);
      const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
      await idb.saveBlob(blobKey(box, id), await blob.arrayBuffer());
      const items = await list(box);
      items.push({ id, name: String(name || 'fil'), type: blob.type || 'application/octet-stream', size: blob.size, kind: options.kind || 'file', label: options.label || '', at: new Date().toISOString() });
      while (items.length > MAX) { const old = items.shift(); if (old) await idb.deleteBlob(blobKey(box, old.id)); }
      await idb.setSetting(listKey(box), items);
      return id;
    }
    /**
     * Take every file out of a box, oldest first; each is given once. A file whose bytes are gone is left out.
     * @param {string} box 'mobile' or 'app' @returns {Promise<Array<{name: string, kind: string, label: string, blob: Blob}>>}
     */
    async function take(box) {
      const items = await list(box);
      if (!items.length) return [];
      await idb.setSetting(listKey(box), []);
      const out = [];
      for (const it of items) {
        const bytes = await idb.loadBlob(blobKey(box, it.id));
        await idb.deleteBlob(blobKey(box, it.id));
        if (bytes) out.push({ name: it.name, kind: it.kind, label: it.label, blob: new Blob([bytes], { type: it.type }) });
      }
      return out;
    }
    /** How many files wait in a box. @param {string} box */
    async function count(box) { return (await list(box)).length; }

    return { list, put, take, count, BOXES, MAX };
  });
})();
