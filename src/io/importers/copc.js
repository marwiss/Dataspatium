// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * COPC (Cloud Optimized Point Cloud 1.0, copc.io): a LAZ 1.4 file whose points lie in an octree, every level a denser sample of the
 * whole cloud. A program that knows only LAZ reads all of it; here a cloud larger than the app shows is read level by level until
 * the budget is full (at least the first level that has points), so that a file of many gigabytes opens by a few reads, evenly thinned.
 * `info` is the record `copc` 1 that comes first in the file, `nodes` the octree's pages (32 bytes an entry; an entry with the point
 * count -1 is a page of its own), and `source` gives the chosen nodes' points as LAS records through engines/laz's chunk decoder.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('io/importers/copc', [], () => {
    const ENTRY = 32;
    /** The most entries of the octree read, against a file that is wrong. */
    const MOST = 2e6;
    const u64 = (dv, at) => dv.getUint32(at, true) + dv.getUint32(at + 4, true) * 4294967296;

    /** The octree's root page, or null for a LAZ file that is not COPC. @param {Uint8Array} head the file's first bytes @param {number} headerSize */
    function info(head, headerSize) {
      const at = headerSize;
      if (headerSize !== 375 || head.length < at + 54 + 160) return null;
      const dv = new DataView(head.buffer, head.byteOffset, head.byteLength);
      if (String.fromCharCode(...head.subarray(at + 2, at + 6)) !== 'copc' || head[at + 6] || dv.getUint16(at + 18, true) !== 1) return null;
      return { offset: u64(dv, at + 54 + 40), size: u64(dv, at + 54 + 48) };
    }

    /**
     * The nodes of the levels that fit in the budget, coarsest first.
     * @param {Blob} file @param {{offset: number, size: number}} root @param {number} budget
     * @returns {Promise<{nodes: Array<{level: number, at: number, bytes: number, count: number}>, level: number, count: number}>}
     */
    async function nodes(file, root, budget) {
      /** @type {Array<{level: number, at: number, bytes: number, count: number}>} */ let open = [{ level: 0, at: root.offset, bytes: root.size, count: -1 }];
      const levels = []; let read = 0;
      const chosen = []; let count = 0; let level = -1;
      for (let l = 0; open.length; l++) {
        // Every page that begins at this level is read before the level is weighed; deeper pages wait.
        for (let page; (page = open.find((n) => n.count === -1 && n.level <= l));) {
          open = open.filter((n) => n !== page);
          if (!(page.at > 0) || page.at + page.bytes > file.size) throw new Error(D.t('las.err.laz.read'));
          const dv = new DataView(await file.slice(page.at, page.at + page.bytes).arrayBuffer());
          for (let o = 0; o + ENTRY <= dv.byteLength; o += ENTRY) {
            if (++read > MOST) throw new Error(D.t('las.err.laz.read'));
            const n = { level: dv.getInt32(o, true), at: u64(dv, o + 16), bytes: dv.getInt32(o + 24, true), count: dv.getInt32(o + 28, true) };
            if (n.level >= l && (n.count > 0 || n.count === -1)) open.push(n);
          }
        }
        const here = open.filter((n) => n.level === l);
        open = open.filter((n) => n.level > l);
        const sum = here.reduce((a, n) => a + n.count, 0);
        if (count && count + sum > budget) break;
        chosen.push(...here); count += sum; level = l; levels.push(sum);
        if (l > 64) break;
      }
      return { nodes: chosen, level, count };
    }

    /**
     * The chosen nodes' points as LAS records, at least `n` at a time.
     * @param {Blob} file @param {Array<{at: number, bytes: number, count: number}>} list @param {number} length a record's
     * @param {(bytes: Uint8Array, count: number) => Promise<ArrayBuffer>} decode
     */
    function source(file, list, length, decode) {
      let i = 0; let have = new Uint8Array(0);
      return async (n) => {
        const parts = [have]; let size = have.length;
        while (size < n * length && i < list.length) {
          const node = list[i++];
          const got = new Uint8Array(await decode(new Uint8Array(await file.slice(node.at, node.at + node.bytes).arrayBuffer()), node.count));
          parts.push(got); size += got.length;
        }
        const all = new Uint8Array(size); let at = 0;
        for (const p of parts) { all.set(p, at); at += p.length; }
        have = all.slice(n * length);
        return all.slice(0, n * length).buffer;
      };
    }
    return { info, nodes, source };
  });
})();
