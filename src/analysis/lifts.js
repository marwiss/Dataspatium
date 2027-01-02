// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The lifts of an IFC file and the storeys each is said to reach (P-3332), for the way between two places (analysis/ways) and never for a
 * way to an exit. A lift is an IfcTransportElement that is an ELEVATOR: in IFC2X3 by its OperationType, from IFC4 on by its PredefinedType,
 * and where it says nothing of its own by its IfcTransportElementType. IFC has no property for the storeys a lift stops at; the storey
 * it stands on (IfcRelContainedInSpatialStructure) and those it is also referred to from (IfcRelReferencedInSpatialStructure) say it.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/lifts', ['data/step-pick', 'data/ifc-places'], (stepPick, places) => {
    const LIFT = 'IFCTRANSPORTELEMENT';
    const RELS = ['IFCBUILDINGSTOREY', 'IFCRELAGGREGATES', 'IFCRELCONTAINEDINSPATIALSTRUCTURE', 'IFCRELREFERENCEDINSPATIALSTRUCTURE', 'IFCRELDEFINESBYTYPE'];
    /** @typedef {{id: number, name: string, parts: number[], storeys: number[]}} Lift parts: the transport elements it is made of; storeys: those said, empty when only the one it stands on is */
    const NONE = () => ({ lifts: /** @type {Lift[]} */ ([]), under: /** @type {Array<[number, number]>} */ ([]) });
    const { refsOf } = stepPick;

    /** @param {any} got the picked records @returns {{lifts: Lift[], under: Array<[number, number]>}} under: what a storey is made of, by its storey, the rooms among it */
    function liftsOf(got) {
      const old = /^IFC2X/.test(String(got.schema)); const of = (/** @type {string} */ cls) => got.records.filter((/** @type {any[]} */ r) => r[1] === cls);
      const all = new Map(of(LIFT).map((/** @type {any[]} */ r) => [r[0], r[2]])); if (!all.size) return NONE();
      const storeys = new Set(of('IFCBUILDINGSTOREY').map((/** @type {any[]} */ r) => r[0])); const parent = new Map(); const stands = new Map(); const also = new Map(); const typed = new Map();
      for (const [, , a] of of('IFCRELAGGREGATES')) for (const id of refsOf(a[5])) parent.set(id, refsOf(a[4])[0]);
      for (const [, , a] of of('IFCRELCONTAINEDINSPATIALSTRUCTURE')) for (const id of refsOf(a[4])) stands.set(id, refsOf(a[5])[0]);
      for (const [, , a] of of('IFCRELREFERENCEDINSPATIALSTRUCTURE')) for (const id of refsOf(a[4])) if (storeys.has(refsOf(a[5])[0])) also.set(id, (also.get(id) || []).concat(refsOf(a[5])[0]));
      const kinds = new Map(of(LIFT + 'TYPE').map((/** @type {any[]} */ r) => [r[0], places.predefinedOf(r[1], r[2], old)]));
      for (const [, , a] of of('IFCRELDEFINESBYTYPE')) if (kinds.has(refsOf(a[5])[0])) for (const id of refsOf(a[4])) typed.set(id, kinds.get(refsOf(a[5])[0]));
      const kindOf = (/** @type {number} */ id) => { const own = places.predefinedOf(LIFT, all.get(id), old); return own && own !== 'NOTDEFINED' ? own : typed.get(id) || null; };
      /** The storey something stands on, through what it is a part of. @param {number} id */
      const storeyOf = (id) => { let at = id; for (let i = 0; i < 64 && at !== undefined; i++) { if (storeys.has(at)) return at; at = stands.has(at) ? stands.get(at) : parent.get(at); } return undefined; };
      // A lift put together of transport elements is one.
      const whole = (/** @type {number} */ id) => { let at = id; while (all.has(parent.get(at))) at = parent.get(at); return at; }; const groups = new Map();
      for (const id of all.keys()) { const g = whole(id); groups.set(g, (groups.get(g) || []).concat(id)); }
      const lifts = /** @type {Lift[]} */ ([]);
      for (const [id, parts] of groups) {
        if (!parts.some((/** @type {number} */ x) => kindOf(x) === 'ELEVATOR')) continue;
        const more = parts.flatMap((/** @type {number} */ x) => also.get(x) || []); const own = storeyOf(id);
        lifts.push({ id, name: String(all.get(id)[2] || ''), parts, storeys: more.length ? Array.from(new Set((own === undefined ? [] : [own]).concat(more))) : [] });
      }
      const under = /** @type {Array<[number, number]>} */ ([]); for (const id of parent.keys()) { const s = storeyOf(id); if (s !== undefined) under.push([id, s]); }
      for (const id of stands.keys()) { const s = storeyOf(id); if (s !== undefined) under.push([id, s]); }
      return { lifts, under };
    }
    /** The lifts of a file; the relations are read only where it has one. @param {Uint8Array} bytes */
    async function read(bytes) {
      const first = await stepPick.pick(bytes, { classes: [LIFT] }); if (!first.records.length) return NONE();
      return liftsOf(await stepPick.pick(bytes, { classes: [LIFT, LIFT + 'TYPE', ...RELS] }));
    }
    return { LIFT, liftsOf, read };
  });
})();
