// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The storeys of a model told apart (P-1412): two buildings may both have a Plan 1, and a drawing, which names its storey, then names
 * the building too: "Plan 1, Gårdshuset". What lies on each is read from the file's own relations, since the element table has only the
 * storey's name. A model whose storeys all have names of their own, as nearly all have, is not read at all.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/storey-names', ['analysis/schedule'], (schedule) => {
    /** The relations up from a thing to what holds it: where the held ones and the holder stand among the attributes. @type {Record<string, [number, number]>} */
    const UP = { IFCRELCONTAINEDINSPATIALSTRUCTURE: [4, 5], IFCRELAGGREGATES: [5, 4], IFCRELNESTS: [5, 4] };
    const low = (v) => String(v).trim().toLowerCase();
    /** @typedef {{id: number, name: string, elevation: number|null, label: string, guid?: string, building?: number|null, has?: (id: number) => boolean, elsewhere?: (id: number) => boolean}} Storey
     *   label: the name, with its building's when another storey has it too, and then also its GlobalId, whether one the element table has on the name lies on it (one on neither is the first's), and whether one lies in another building */

    /** @param {any} engine the model's @param {any} facts its `model` facts @returns {Promise<Storey[]>} in the facts' order */
    async function of(engine, facts) {
      const list = facts && Array.isArray(facts.storeys) ? facts.storeys : []; const count = new Map();
      for (const s of list) count.set(low(s.name), (count.get(low(s.name)) || 0) + 1);
      const out = list.map((s) => Object.assign({}, s, { name: String(s.name), label: String(s.name) })); if (!out.some((s) => count.get(low(s.name)) > 1)) return out;
      const r = await engine.exec(`select id, typ, attribut from _entities where upper(typ) in (${['IFCBUILDING', 'IFCBUILDINGSTOREY'].concat(Object.keys(UP)).map((x) => `'${x}'`).join(', ')}) order by id`).catch(() => []);
      const up = new Map(); const buildings = new Map(); const guids = new Map();
      for (const [no, typ, args] of r[0] ? r[0].values : []) {
        const cls = String(typ).toUpperCase(); const a = schedule.argsOf(String(args || ''));
        if (cls === 'IFCBUILDING') buildings.set(Number(no), typeof a[2] === 'string' ? a[2].trim() : ''); else if (cls === 'IFCBUILDINGSTOREY') guids.set(Number(no), String(a[0] || ''));
        else {
          const [held, holder] = UP[cls]; const to = a[holder] && a[holder].r;
          // What an element is contained in goes before what it is a part of.
          if (to !== undefined && Array.isArray(a[held])) for (const x of a[held]) if (x && x.r !== undefined && (held === 4 || !up.has(x.r))) up.set(x.r, to);
        }
      }
      /** The nearest of some things from one and up, or null. @param {number} id @param {Map<number, any>} among @returns {number|null} */
      const from = (id, among) => { for (let x = id, guard = 0; x !== undefined && guard < 64; x = up.get(x), guard++) if (among.has(x)) return x; return null; };
      const used = new Set(out.map((s) => low(s.name)));
      out.forEach((s, i) => {
        s.building = from(s.id, buildings); if (count.get(low(s.name)) < 2) return;
        s.guid = guids.get(s.id) || ''; const twins = out.filter((x) => low(x.name) === low(s.name)); const first = twins[0] === s;
        const base = [s.name, s.building === null ? '' : buildings.get(s.building)].filter(Boolean).join(', '); let label = base; for (let k = 2; used.has(low(label)); k++) label = `${base} (${k})`; used.add(low(label)); out[i].label = label;
        s.has = (id) => { const at = from(id, guids); return at === s.id || (first && !twins.some((x) => x.id === at)); };
        s.elsewhere = (id) => { const at = from(id, buildings); return s.building !== null && at !== null && at !== s.building; };
      });
      return out;
    }
    /**
     * A storey's floor in the world: its placement's height, else its elevation (which counts from the building's zero), when its elements
     * agree, whatever stands or hangs below it, as a footing; else their lowest point (P-3089).
     * @param {any} frame the storey's `frame` @param {number|null|undefined} elevation @param {{min: number[], max: number[]}} box its elements' @returns {number}
     */
    function floorOf(frame, elevation, box) {
      const own = [frame && Array.isArray(frame.origin) ? frame.origin[2] : null, elevation].find((z) => typeof z === 'number' && z >= box.min[2] - 1 && z <= box.max[2]);
      return own === undefined || own === null ? box.min[2] : own;
    }
    return { of, floorOf };
  });
})();
