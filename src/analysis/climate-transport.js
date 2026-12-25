// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The project's own transports to the building site (A4) in the climate declaration (P-890). Boverket lets the builder count A4 with
 * details of the project's transports together with the climate database's values for the fuel, never with an EPD's A4 (BFS 2021:7,
 * 5 §; boverket.se, Indata för transport i byggproduktionsskedet, changed 11 June 2026), in one of two ways per material:
 *   - `distance`: tonnes × km × MJ per tonne-kilometre × kg CO₂e per MJ of the fuel, summed over the legs;
 *   - `fuel`: the fuel used for all of the material's transport, empty returns included, × its value.
 * The database gives each product its generic legs (distance, vehicle, energy per tonne-kilometre and fuel), and those give back its own
 * A4 (tried on every product of version 02.07.000), so they are where the person starts. The transports are kept per model, since they
 * are the project's. The waste (A5) stays the database's, as its transport is in A5. Pure: no DOM, no network, nothing stored here.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/climate-transport', ['analysis/climate'], (climate) => {
    const WAYS = ['distance', 'fuel'];
    const MJ_PER_KWH = 3.6;
    const positive = (v) => typeof v === 'number' && Number.isFinite(v) && v > 0;

    /** An energy resource of the database by its id. @param {any} db @param {any} id */
    const energyResource = (db, id) => ((db && db.energy) || []).find((r) => r.id === String(id)) || null;
    /** How much of the resource's own unit one of a unit is, null when it cannot be told. @param {any} r @param {string} unit */
    function energyFactor(r, unit) {
      if (unit === r.unit) return 1;
      if (r.unit !== 'MJ' && r.unit !== 'kWh') return null;
      const mj = unit === 'MJ' ? 1 : unit === 'kWh' ? MJ_PER_KWH : r.per && r.per.unit === unit ? r.per.value : null;
      return mj === null ? null : r.unit === 'kWh' ? mj / MJ_PER_KWH : mj;
    }

    /** An energy resource's value now: the first year's where the database has one per year (analysis/climate-br18). @param {any} r @returns {number} */
    const valueNow = (r) => (typeof r.now === 'number' ? r.now : r.value);

    /**
     * @typedef {{km: number|null, perTkm: number|null, fuel: string, vehicle: string}} Leg
     * @typedef {{way: 'distance'|'fuel', legs: Leg[], fuel: string, amount: number|null, unit: string}} Transport
     */
    /** One material's transport, clean; null for nothing. @param {any} v @returns {Transport|null} */
    function clean(v) {
      if (!v || !WAYS.includes(v.way)) return null;
      const leg = (l) => ({ km: positive(l.km) ? l.km : null, perTkm: positive(l.perTkm) ? l.perTkm : null, fuel: String(l.fuel || ''), vehicle: String(l.vehicle || '') });
      return { way: v.way, legs: v.way === 'distance' && Array.isArray(v.legs) ? v.legs.map((l) => leg(l || {})) : [], fuel: v.way === 'fuel' ? String(v.fuel || '') : '', amount: v.way === 'fuel' && positive(v.amount) ? v.amount : null, unit: v.way === 'fuel' ? String(v.unit || '') : '' };
    }
    /** Every material's. @param {any} all @returns {Record<string, Transport>} */
    const cleanAll = (all) => Object.fromEntries(Object.entries(all && typeof all === 'object' ? all : {}).map(([k, v]) => [k, /** @type {Transport} */ (clean(v))]).filter((x) => x[1]));

    /** Where the person starts: the product's own legs in the database, else one empty leg. @param {any} resource @returns {Transport} */
    const start = (resource) => ({ way: 'distance', fuel: '', amount: null, unit: '', legs: resource && Array.isArray(resource.transport) && resource.transport.length ? resource.transport.map((l) => Object.assign({}, l)) : [{ km: null, perTkm: null, fuel: '', vehicle: '' }] });
    /** The vehicles of the database with their energy per tonne-kilometre and fuel, once each, the most common first. @param {any} db @returns {Leg[]} */
    function vehicles(db) {
      const by = new Map();
      for (const r of (db && db.resources) || []) for (const l of r.transport || []) { const k = l.vehicle + '|' + l.perTkm; const g = by.get(k) || { leg: Object.assign({}, l, { km: null }), n: 0 }; g.n++; by.set(k, g); }
      return Array.from(by.values()).sort((a, b) => b.n - a.n).map((g) => g.leg);
    }

    /** kg CO₂e per kg of the material over the legs, null when anything is missing. @param {Transport} tr @param {any} db */
    function perKg(tr, db) {
      if (!tr.legs.length) return null;
      let sum = 0;
      for (const l of tr.legs) {
        const r = energyResource(db, l.fuel); const f = r ? energyFactor(r, 'MJ') : null;
        if (f === null || !positive(l.km) || !positive(l.perTkm)) return null;
        sum += /** @type {number} */ (l.km) * /** @type {number} */ (l.perTkm) * f * valueNow(r) / 1000;
      }
      return sum;
    }
    /** kg CO₂e of all the fuel, null when anything is missing. @param {Transport} tr @param {any} db */
    function ofFuel(tr, db) {
      const r = energyResource(db, tr.fuel); const f = r ? energyFactor(r, tr.unit) : null;
      return f === null || !positive(tr.amount) ? null : /** @type {number} */ (tr.amount) * f * valueNow(r);
    }
    /** Whether a transport has all it needs. @param {Transport} tr @param {any} db */
    const whole = (tr, db) => (tr.way === 'fuel' ? ofFuel(tr, db) : perKg(tr, db)) !== null;

    /**
     * The rows of climate.compute with the project's transports in A4: the declared rows of each material that has one, by their weight
     * (fuel is shared out by it). A row keeps the generic A4 and says why in `transportReason` when the details are not whole ('data')
     * or it has no weight ('mass'); a row that counts has `transport`. Other rows are left as they are.
     * @param {any[]} rows @param {Record<string, Transport>} transports by material key @param {any} db
     */
    function apply(rows, transports, db) {
      const all = transports || {};
      if (!Object.keys(all).length) return rows;
      const goes = (r) => !!all[r.key] && !!r.gwp && climate.DECLARED.includes(r.category);
      const mass = new Map();
      for (const r of rows) if (goes(r) && positive(r.mass)) mass.set(r.key, (mass.get(r.key) || 0) + r.mass);
      const rate = (key) => { const tr = all[key]; return tr.way === 'fuel' ? /** @type {number} */ (ofFuel(tr, db)) / mass.get(key) : /** @type {number} */ (perKg(tr, db)); };
      return rows.map((r) => {
        if (!goes(r)) return r;
        if (!whole(all[r.key], db)) return Object.assign({}, r, { transportReason: 'data' });
        if (!positive(r.mass)) return Object.assign({}, r, { transportReason: 'mass' });
        const a4 = r.mass * rate(r.key);
        return Object.assign({}, r, { transport: true, gwp: Object.assign({}, r.gwp, { a4, total: (r.gwp.a1a3 || 0) + a4 + (r.gwp.a5 || 0) }) });
      });
    }
    /**
     * What the project's transports give per material: weight, A4 and rows, with the reason when some rows are not counted.
     * @param {any[]} rows apply's @returns {Map<string, {label: string, mass: number, a4: number, counted: number, reason: string}>}
     */
    function byMaterial(rows) {
      const by = new Map();
      for (const r of rows) {
        if (!r.transport && !r.transportReason) continue;
        const g = by.get(r.key) || { label: r.label, mass: 0, a4: 0, counted: 0, reason: '' };
        if (r.transport) { g.mass += r.mass; g.a4 += r.gwp.a4; g.counted++; } else g.reason = g.reason || r.transportReason;
        by.set(r.key, g);
      }
      return by;
    }
    return { WAYS, energyResource, energyFactor, valueNow, clean, cleanAll, start, vehicles, perKg, ofFuel, whole, apply, byMaterial };
  });
})();
