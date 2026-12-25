// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A building tried on another place than its own (P-460): the model's elements, set down with the middle of the building on a point
 * and turned, are measured and checked there as the card Pröva mot detaljplanen checks them where the model stands (data/plan-check):
 * the basis at the place (data/plan-basis), the binding plan's provisions, and the conditions and buildings around from the
 * workspace's map layers (data/site-facts). The model is not changed and needs no georeference.
 *
 * `judge` sums it up in a word, and never says that a permit will be given: the board decides, and much of what it weighs is in no
 * plan and no model. `missing` names the conditions the workspace has no layer for, so that silence is not read as an answer. The
 * model's own height above sea level is not used, since it belongs to another place: heights are measured from the building's lowest
 * point, and a height over the zero plane stays unknown.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/site-trial', ['data/plan-basis', 'data/plan-check', 'data/plan-meter', 'data/site-facts', 'data/site-layers'], (planBasis, planCheck, planMeter, siteFacts, siteLayers) => {
    /** The conditions that weigh against a building where they hold it; the soil (`mark`) is a fact about the ground. */
    const AGAINST = ['strandskydd', 'lamning', 'natur', 'riksintresse', 'oversvamning', 'skred'];
    const turn = () => new Promise((resolve) => setTimeout(resolve, 0));

    /** The middle of the parts seen from above, in the model's metres, with the extent; null for none. @param {Array<{tris: ArrayLike<number>}>} parts */
    function extentOf(parts) {
      let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity;
      for (const p of parts) for (let i = 0; i + 2 < p.tris.length; i += 3) { const x = p.tris[i]; const y = p.tris[i + 1]; if (!Number.isFinite(x) || !Number.isFinite(y)) continue; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      return x0 <= x1 && y0 <= y1 ? { middle: [(x0 + x1) / 2, (y0 + y1) / 2], box: [x0, y0, x1, y1] } : null;
    }
    /**
     * The placement that sets the point `middle` of the model down on a spot. A georeferenced model keeps the direction it has on the
     * map, one without lies with its y axis to grid north; `turn` degrees anticlockwise are added.
     * @param {number[]} middle @param {any} own the model's own placement, or null @param {{e: number, n: number, turn?: number}} spot SWEREF 99 TM
     */
    function placeAt(middle, own, spot) {
      const a = (Number(spot.turn) || 0) * Math.PI / 180; const cos = Math.cos(a); const sin = Math.sin(a);
      const from = own ? own.toTM(middle[0], middle[1]) : middle;
      return { from: 'trial', crs: 'EPSG:3006', z0: null, toTM: (x, y) => { const q = own ? own.toTM(x, y) : [x, y]; const u = q[0] - from[0]; const v = q[1] - from[1]; return [spot.e + cos * u - sin * v, spot.n + sin * u + cos * v]; } };
    }

    /** @type {WeakMap<any[], number[]>} the footprint's middle for the parts measured, which stays while the building is dropped again */
    const middles = new WeakMap();
    /**
     * The middle of the building's footprint in the model's metres: of the outline that counts as building area, so that a terrace, a
     * low slab or the eaves do not draw the building away from the spot; of all parts when nothing counts. Null for no geometry.
     * @param {any[]} parts @param {{e: number, n: number}} spot where the outline is measured
     */
    async function middleOf(parts, spot) {
      const kept = middles.get(parts);
      if (kept) return kept;
      const all = extentOf(parts);
      if (!all) return null;
      const ring = (await planCheck.buildingOf(parts, placeAt(all.middle, null, { e: spot.e, n: spot.n }), { turn })).ring;
      const mid = (k) => ring.reduce((m, p) => [Math.min(m[0], p[k]), Math.max(m[1], p[k])], [Infinity, -Infinity]).reduce((a, b) => a + b, 0) / 2;
      const middle = ring.length > 3 ? [all.middle[0] + mid(0) - spot.e, all.middle[1] + mid(1) - spot.n] : all.middle;
      middles.set(parts, middle);
      return middle;
    }

    /**
     * The model tried on a spot.
     * @param {string} modelId @param {{e: number, n: number, turn?: number}} spot SWEREF 99 TM and degrees @param {any[]} list the workspace's datasets
     * @returns {Promise<any>} {building, basis, plan, findings, conditions, neighbours, missing, verdict}
     */
    async function run(modelId, spot, list) {
      const base = await planMeter.partsOf(modelId, null, { unplaced: true });
      const middle = await middleOf(base.parts, spot);
      if (!middle) throw new Error(D.t('plancheck.err.empty'));
      const place = placeAt(middle, base.place, spot);
      const building = await planCheck.buildingOf(base.parts, place, { turn, levels: base.levels });
      // The layers are read around the building, so their placement has its origin there.
      const near = { toTM: (x, y) => [spot.e + x, spot.n + y] };
      const at = { e: spot.e, n: spot.n };
      const found = await planBasis.basisOf(modelId, at, list);
      const plan = found.plans[0] || null;
      const quiet = (promise, none) => promise.catch((err) => { D.log('site-trial', err); return none; });
      const conditions = await quiet(siteFacts.conditionsOf(near, building.ring, list), []);
      const neighbours = await quiet(siteFacts.neighboursOf(near, building.ring, list), null);
      let findings = [];
      if (plan) {
        const { rows, entryOf, regulation, facts } = await planMeter.planOf(plan.id);
        const parcels = planCheck.needsParcels(rows, facts) ? await planMeter.parcelsOf(near, list) : null;
        findings = planCheck.check(building, rows, { entryOf, parcels, regulation, plan: facts }).findings;
      }
      const covered = new Set(conditions.map((c) => c.theme));
      const r = { building, spot, basis: found, plan, findings, conditions, neighbours, missing: siteLayers.THEMES.map((x) => x[0]).filter((k) => !covered.has(k)) };
      return Object.assign(r, { verdict: judge(r) });
    }

    /**
     * What the answers come to:
     * - against: a binding plan has provisions the building does not meet
     * - proposal: only a plan that does not apply yet holds the place
     * - unknown: the basis is not known
     * - mapped: a plan holds the place, but the workspace has none of its provisions (only a map of plans, data/plan-maps)
     * - location: no plan by the municipality, so the board tries the place
     * - weigh: nothing in the plan is broken, but something is for a person to weigh (a finding unknown, a protected area, a building there)
     * - clear: nothing the app can try speaks against it
     * @param {{basis: {basis: string, plans?: any[], mapped?: any[]}, findings: Array<{status: string, check?: string, empty?: boolean}>, conditions: Array<{theme: string, inside: boolean}>, neighbours: {overlapping: number}|null}} r
     * @returns {{key: string, fails: number, unknown: number, conditions: string[]}}
     */
    function judge(r) {
      const fails = r.findings.filter((f) => f.status === 'fail').length; const unknown = r.findings.filter((f) => f.status === 'unknown').length;
      const conditions = Array.from(new Set(r.conditions.filter((c) => c.inside && AGAINST.includes(c.theme)).map((c) => c.theme)));
      const basis = r.basis.basis;
      const bare = r.findings.every((f) => f.check === 'nouse' && f.empty) && (basis === 'detaljplan' || (basis === 'omradesbestammelser' && !(r.basis.plans || []).length));
      const key = basis === 'forslag' ? 'proposal' : basis === 'okand' ? 'unknown' : bare ? 'mapped' : fails ? 'against' : basis === 'ingen' || basis === 'omradesbestammelser' ? 'location'
        : unknown || conditions.length || (r.neighbours && r.neighbours.overlapping) ? 'weigh' : 'clear';
      return { key, fails, unknown, conditions };
    }
    return { AGAINST, extentOf, middleOf, placeAt, run, judge };
  });
})();
