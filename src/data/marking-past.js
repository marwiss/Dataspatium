// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Markings that a line has left behind (P-2244): a line changed and saved without its markings has them where it lay before, and the file
 * no longer says where that was. The copies the app has from before (what Ångra holds and the versions saved with the model) do: the
 * oldest in a row in which the marking has the faces it still has, and lies on the road, tells what line it was painted by.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/marking-past', ['data/alignment', 'data/road-redraw'], (alignment, redraw) => {
    /** The most copies opened, the newest. */
    const MOST = 20;
    const same = (/** @type {number[][][]|null} */ a, /** @type {number[][][]|null} */ b) => !!a && !!b && a.length === b.length && a.every((f, i) => f.length === b[i].length && f.every((p, k) => p.every((v, j) => Math.abs(v - b[i][k][j]) < 1e-4)));

    /**
     * @param {Array<{guid: string, line: any, features: any[]}>} lines the file's lines with their markings @param {Array<{key: string, bytes: () => Promise<Uint8Array|null>}>} copies newest first
     * @param {(what: 'alignments'|'followers', key: string, bytes: () => Promise<Uint8Array>, id?: number) => Promise<any>} ask data/ifc-step's details
     * @param {{onProgress?: (done: number, total: number) => void, stopped?: () => boolean, most?: number}} [hooks]
     * @returns {Promise<{past: Map<string, Map<string, {was: any, road: (d: number) => any}>>, looked: number}|null>} for each line's GlobalId its markings left behind, by id; null when stopped
     */
    async function find(lines, copies, ask, hooks = {}) {
      const past = new Map(lines.map((x) => [x.guid, new Map()])); const wanted = new Map(lines.map((x) => [x.guid, new Map(x.features.filter((y) => y.faces && y.faces.length).map((y) => [y.guid, y]))])); let looked = 0; const list = copies.slice(0, hooks.most || MOST);
      for (let i = 0; i < list.length; i++) {
        if (hooks.stopped && hooks.stopped()) return null; if (!Array.from(wanted.values()).some((x) => x.size)) break; if (hooks.onProgress) hooks.onProgress(i, list.length);
        // A copy that is gone or cannot be read is passed over.
        const bytes = await list[i].bytes().catch((err) => { D.log('marking-past', err); return null; }); if (!bytes) continue; const give = async () => bytes; looked += 1;
        const { alignments } = await ask('alignments', list[i].key, give);
        for (const x of lines) {
          const left = wanted.get(x.guid); const a = left.size ? alignments.find((/** @type {any} */ y) => y.guid === x.guid) : null; if (!a || !a.horizontal.length) continue;
          let line; try { line = alignment.lineOf(a); } catch (_err) { continue; }
          const things = await ask('followers', list[i].key, give, a.id); const road = redraw.roadOf(things.swept); const moved = redraw.lineChanged(line, x.line); const there = new Map(things.features.map((/** @type {any} */ y) => [y.guid, y]));
          for (const [guid, y] of Array.from(left)) {
            const was = there.get(guid); if (!was || !same(was.faces, y.faces)) { left.delete(guid); continue; } if (!redraw.liesOn(was.faces, line, road)) continue;
            if (moved) past.get(x.guid).set(String(y.id), { was: line, road }); else past.get(x.guid).delete(String(y.id));
          }
        }
      }
      return { past, looked };
    }
    return { MOST, find };
  });
})();
