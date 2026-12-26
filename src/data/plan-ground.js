// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The ground under a plan or a building from a terrain the person already has in the workspace (P-748): a raster of heights (one
 * band, not a picture's eight bits), a LandXML surface or a point cloud, read by data/ground-measure. Any other mesh is left out,
 * since it may be a building. The one that covers most of the places asked for is taken, and its name goes along so that it can be
 * told. Nothing is fetched. The heights are taken to be in the plan's own height system, which the datasets do not say.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/plan-ground', ['data/ground-measure'], (measure) => {
    /** At most this many datasets are tried. */
    const MOST = 8;
    /** Whether a dataset can be taken for the ground without the person pointing it out. @param {any} ds the dataset's record */
    function isTerrain(ds) {
      const kind = measure.kindOf(ds);
      if (kind === 'raster') return ds.raster.files.some((f) => f.bands === 1 && Number(f.bits) > 8);
      return kind === 'points' || (kind === 'surface' && !!ds.model && ds.model.format === 'landxml');
    }
    /**
     * The ground at some places. @param {any[]} list the workspace's records @param {number[][]} places [lon, lat]
     * @returns {Promise<{at: (lon: number, lat: number) => number|null, name: string, covered: number}|null>} `covered` how many of
     *   the places have a height; null when no dataset has any
     */
    async function ofWorkspace(list, places) {
      if (!places.length) return null;
      const xs = places.map((p) => p[0]); const ys = places.map((p) => p[1]);
      const box = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
      let best = /** @type {any} */ (null);
      for (const ds of (list || []).filter(isTerrain).slice(0, MOST)) {
        // One that lies elsewhere, or is too large to read, is no answer; the next is tried.
        const got = await measure.groundOf(ds, box).catch((err) => { D.log('plan-ground', ds.name, err); return null; });
        if (!got) continue;
        const covered = places.filter((p) => got.heightAt(p) !== null).length;
        if (covered && (!best || covered > best.covered)) best = { at: (lon, lat) => got.heightAt([lon, lat]), name: got.name, id: ds.id, covered };
        if (covered === places.length) break;
      }
      return best;
    }
    return { isTerrain, ofWorkspace };
  });
})();
