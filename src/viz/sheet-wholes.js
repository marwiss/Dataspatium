// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A whole with a body and the parts that fill it, on a plan and a section (P-2637; viz/model-sheets): cut together the wall and its boards
 * would be hatched over each other. The parts say more, so the whole gives its hatching up where theirs fill the cut
 * (data/counted-once FILLED), and keeps its outline, its measures and its label. A cladding on a wall leaves the wall as it is.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/sheet-wholes', ['data/counted-once', 'data/datasets'], (once, datasets) => {
    /** The parts of each whole that has a body. @param {string} datasetId @returns {Promise<Map<number, number[]>>} */
    async function read(datasetId) {
      const { engine } = await datasets.ensureOpen(datasetId); const out = new Map();
      const list = await once.read(async (sql) => { const r = await engine.exec(sql); return r[0] ? r[0].values : []; }, async () => new Map());
      const kids = new Map(); for (const e of list) if (e.parent !== null) kids.set(e.parent, (kids.get(e.parent) || []).concat(e.id));
      for (const e of list) if (e.body && kids.has(e.id)) { const all = new Set(); const walk = (/** @type {number} */ id) => { for (const k of kids.get(id) || []) if (k !== e.id && !all.has(k)) { all.add(k); walk(k); } }; walk(e.id); out.set(e.id, Array.from(all)); }
      return out;
    }
    /**
     * Marks the cuts of the wholes that their parts tell (`told`). @param {Array<{id: number, segments: number[], told?: boolean}>} cuts
     * @param {Map<number, number[]>} wholes read's @param {(segments: number[]) => number} areaOf the area within a cut's lines
     */
    function mark(cuts, wholes, areaOf) {
      if (!wholes.size) return; const by = new Map(cuts.map((c) => [c.id, c]));
      for (const c of cuts) {
        const parts = (wholes.get(c.id) || []).map((id) => by.get(id)).filter(Boolean); if (!parts.length) continue;
        const own = areaOf(c.segments); if (own > 0 && parts.reduce((n, p) => n + areaOf(/** @type {any} */ (p).segments), 0) >= once.FILLED * own) c.told = true;
      }
    }
    return { read, mark };
  });
})();
