// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The design facts of a road and its parts (P-1947): IFC 4.3's own set Pset_RoadDesignCriteriaCommon, on the classes and kinds that its
 * template is for, in the units a road designer uses (km/h, %, m), as the step that writes them, and which parts lack them. A part
 * without a fact has the one of the nearest whole that has it. Pure functions over data/ifc-details' `roadparts`.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/road-parts', [], () => {
    const PSET = 'Pset_RoadDesignCriteriaCommon';
    /** The kinds of IfcRoadPart that the set is for; beside them IfcRoad itself. */
    const KINDS = ['ROADSEGMENT', 'INTERSECTION', 'ROUNDABOUT', 'TOLLPLAZA', 'PEDESTRIAN_CROSSING', 'BICYCLECROSSING', 'RAILWAYCROSSING'];
    /** The kinds that carry the traffic along the road, which are asked for every fact. */
    const CARRIES = ['ROADSEGMENT', 'INTERSECTION', 'ROUNDABOUT'];
    /** The set's facts: how a value shown is to the value read (metres, metres a second, ratio), and the check that tells it is missing. */
    const FIELDS = [{ name: 'DesignSpeed', by: 1 / 3.6, unit: 'km/h', check: 'V02' }, { name: 'DesignTrafficVolume', by: 1, unit: '', whole: true, check: 'V03' }, { name: 'RoadDesignClass', by: 0, unit: '', check: 'V04' }, { name: 'DesignVehicleClass', by: 0, unit: '', check: 'V05' },
      { name: 'LaneWidth', by: 1, unit: 'm', check: 'V06' }, { name: 'NumberOfThroughLanes', by: 1, unit: '', whole: true, check: 'V07' }, { name: 'Crossfall', by: 0.01, unit: '%', signed: true, check: 'V08' }];
    const CHECKS = [{ id: 'V01', severity: 'minor' }].concat(FIELDS.map((f) => ({ id: f.check, severity: f.name === 'DesignSpeed' ? 'minor' : 'info' })));
    /** Written with twelve digits and shown with six, so that 80 km/h comes back as 80. */
    const tidy = (/** @type {number} */ v, digits = 12) => Number(v.toPrecision(digits));
    /** Whether the set is for a class and kind. @param {string} cls @param {string} [kind] */
    const takes = (cls, kind) => cls === 'IfcRoad' || (cls === 'IfcRoadPart' && KINDS.includes(String(kind || '').toUpperCase()));
    /**
     * The facts as they are shown where one of the file's unit of speed is `speedUnit` metres a second: with null the file names no unit, and
     * the speed is the number as it stands. @param {number|null} [speedUnit]
     */
    const fieldsFor = (speedUnit) => (speedUnit === null ? FIELDS.map((f) => (f.name === 'DesignSpeed' ? Object.assign({}, f, { by: 1, unit: '' }) : f)) : FIELDS);
    /** A part's own facts as they are shown. @param {any} part @returns {Record<string, string>} */
    const shownOf = (part) => Object.fromEntries(fieldsFor(part ? part.speedUnit : undefined).map((f) => { const v = part && part.design ? part.design[f.name] : null; return [f.name, v === null || v === undefined ? '' : f.by && !f.whole ? String(tidy(Number(v) / f.by, 6)) : String(v)]; }));
    /**
     * What is typed as the values of a step. @param {Record<string, any>} typed @param {Record<string, string>} [before] shownOf's of the part: only what differs is written @param {number|null} [speedUnit] the metres a second of the unit the part's speed is in, in which the core takes it; null when the file names none
     * @returns {{properties: Array<{name: string, value: number|string}>, gone: string[], bad: {name: string, why: 'number'|'over'|'whole'}|null}} `gone`: those that are to be taken away
     */
    function stepOf(typed, before = {}, speedUnit = 1) {
      const properties = []; const gone = [];
      for (const f of fieldsFor(speedUnit)) {
        const raw = String(typed[f.name] === undefined || typed[f.name] === null ? '' : typed[f.name]).trim(); const was = before[f.name] || ''; if (raw === was) continue;
        if (!raw) { gone.push(f.name); continue; }
        if (!f.by) { properties.push({ name: f.name, value: raw }); continue; }
        const v = Number(raw.replace(/\s/g, '').replace(',', '.')); if (!Number.isFinite(v)) return { properties: [], gone: [], bad: { name: f.name, why: 'number' } };
        if (!f.signed && !(v > 0)) return { properties: [], gone: [], bad: { name: f.name, why: 'over' } }; if (f.whole && !Number.isInteger(v)) return { properties: [], gone: [], bad: { name: f.name, why: 'whole' } };
        if (was && v === Number(was)) continue;
        properties.push({ name: f.name, value: f.whole ? v : tidy(v * f.by / (f.name === 'DesignSpeed' && speedUnit ? speedUnit : 1)) });
      }
      return { properties, gone, bad: null };
    }
    /** Every road and part with its facts as shown, its own or the nearest whole's, and `from`, the whole each came from. @param {any[]} parts @returns {any[]} */
    function filledOf(parts) {
      const byId = new Map(parts.map((x) => [x.id, x]));
      return parts.map((x) => {
        const facts = /** @type {Record<string, string>} */ ({}); const from = /** @type {Record<string, any>} */ ({});
        for (const f of FIELDS) { let at = x; for (let n = 0; at && !shownOf(at)[f.name] && n < 32; n++) at = byId.get(at.whole); facts[f.name] = at ? shownOf(at)[f.name] : ''; if (at && at !== x) from[f.name] = at; }
        return Object.assign({}, x, { facts, from });
      });
    }
    /**
     * What is missing, by check. A road that has parts of a kind that carries traffic is asked through them. @param {any[]} parts
     * @returns {{checks: Record<string, any[]>, asked: any[], parts: any[]}}
     */
    function missingOf(parts) {
      const all = filledOf(parts).filter((x) => /^IfcRoad(Part)?$/.test(x.cls)); const named = (/** @type {any} */ x) => ({ id: x.id, guid: x.guid, typ: x.cls, namn: x.name });
      const carrying = all.filter((x) => x.cls === 'IfcRoadPart' && CARRIES.includes(x.kind)); const under = new Set(); const byId = new Map(all.map((x) => [x.id, x]));
      for (const x of carrying) { let at = byId.get(x.whole); for (let n = 0; at && n < 32; n++) { under.add(at.id); at = byId.get(at.whole); } }
      const asked = carrying.concat(all.filter((x) => x.cls === 'IfcRoad' && !under.has(x.id)));
      return { asked, parts: all, checks: Object.fromEntries([['V01', all.filter((x) => x.cls === 'IfcRoadPart' && (!x.kind || x.kind === 'NOTDEFINED')).map(named)]].concat(/** @type {any} */ (FIELDS.map((f) => [f.check, asked.filter((x) => !x.facts[f.name]).map(named)])))) };
    }
    return { PSET, KINDS, CARRIES, FIELDS, fieldsFor, CHECKS, takes, shownOf, stepOf, filledOf, missingOf };
  });
})();
