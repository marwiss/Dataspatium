// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The coordination matrix (UL-124, the study of bim-skills, proposal 2): named checks between groups of IFC classes, each with its
 * tolerance for a hard clash and, where the trades need room, a clearance, run together. The whole matrix costs two runs of the
 * clash check, not one per check: one for intersections at the smallest tolerance and one for clearances at the largest, on every
 * class of the matrix; each clash found then goes to the check its two classes belong to, and is kept when it passes that check's
 * own tolerance or clearance. A pair that both intersects and lies too near is a hard clash only. The values are the study's,
 * written here as our own table; a model may have its own in their place, with where they are from (data/clash-store distances, P-1604).
 * What stands in the service space of an installation is under a check of its own, `space`, which has no distance.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/clash-matrix', ['analysis/clash', 'analysis/clash-triage'], (clash, triage) => {
    const C = triage.CLASSES;
    /** The groups of the matrix: the structure's members, the building's own parts, ducts, pipes (and sprinkler) and cables. */
    const GROUPS = { str: C.str, arc: C.shared.concat(C.arc.filter((x) => !/Space|Furnish|Furniture/.test(x))), hvac: C.hvac, pipes: C.pipes, ele: C.ele };
    /** The checks: groups A and B, a hard clash deeper than `hard` mm, and when given, nearer than `clearance` mm. */
    const CHECKS = [
      { id: 'str-arc', a: 'str', b: 'arc', hard: 10, clearance: null },
      { id: 'str-hvac', a: 'str', b: 'hvac', hard: 10, clearance: 50 },
      { id: 'str-pipes', a: 'str', b: 'pipes', hard: 10, clearance: 25 },
      { id: 'str-ele', a: 'str', b: 'ele', hard: 10, clearance: 25 },
      { id: 'arc-hvac', a: 'arc', b: 'hvac', hard: 10, clearance: null },
      { id: 'arc-pipes', a: 'arc', b: 'pipes', hard: 10, clearance: null },
      { id: 'arc-ele', a: 'arc', b: 'ele', hard: 10, clearance: null },
      { id: 'hvac-pipes', a: 'hvac', b: 'pipes', hard: 5, clearance: 25 },
      { id: 'hvac-ele', a: 'hvac', b: 'ele', hard: 5, clearance: 50 },
      { id: 'pipes-ele', a: 'pipes', b: 'ele', hard: 5, clearance: 25 },
      { id: 'hvac-hvac', a: 'hvac', b: 'hvac', hard: 5, clearance: null },
      { id: 'pipes-pipes', a: 'pipes', b: 'pipes', hard: 5, clearance: null },
    ];
    /** The check of the service spaces, which the model itself has the measures of. */
    const SPACE = 'space';
    /** A length in millimetres, or `other` for what is none. */
    const length = (v, /** @type {any} */ other) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) || Number(v) < 0 ? other : Number(v));
    /**
     * The checks with a model's own distances in the place of the app's.
     * @param {Record<string, {hard?: any, clearance?: any, source?: string}>|null} [own] by the check's id @returns {Array<{id: string, a: string, b: string, hard: number, clearance: number|null, source?: string}>}
     */
    const checksWith = (own) => CHECKS.map((k) => { const x = own && own[k.id]; return x ? Object.assign({}, k, { hard: length(x.hard, k.hard), clearance: length(x.clearance, null) || null, source: String(x.source || '') }) : k; });
    /** An element's group; the insulation of a pipe or a duct is in that of what it covers. */
    const groupOf = (x) => { const typ = x.covers ? x.covers.typ : x.typ; return Object.keys(GROUPS).find((g) => GROUPS[g].includes(typ)) || null; };

    /**
     * The check a clash belongs to, by the groups of its two classes in either order, or null when the matrix does not pair them.
     * @param {any} c @param {any[]} [checks] checksWith's @returns {any|null}
     */
    function checkOf(c, checks = CHECKS) {
      const ga = groupOf(c.a); const gb = groupOf(c.b);
      if (!ga || !gb) return null;
      return checks.find((k) => (k.a === ga && k.b === gb) || (k.a === gb && k.b === ga)) || null;
    }

    /**
     * Sorts the two runs' clashes into the checks: an intersection kept when deeper than its check's tolerance, a clearance when
     * nearer than its check's clearance and the pair is not already a hard clash. Each clash kept gets `check`, the check's id.
     * @param {any[]} hard the intersection run's clashes @param {any[]} near the clearance run's clashes @param {any[]} [checks] checksWith's @returns {any[]}
     */
    function sortInto(hard, near, checks = CHECKS) {
      const out = []; const hit = new Set();
      for (const c of hard) {
        if (c.kind === 'space') { out.push(Object.assign({}, c, { check: SPACE })); continue; }
        const k = checkOf(c, checks);
        if (!k || !((Number(c.depth) || 0) > k.hard / 1000)) continue;
        hit.add(clash.keyOf(Object.assign({}, c, { kind: 'intersection' })));
        out.push(Object.assign({}, c, { check: k.id }));
      }
      for (const c of near) {
        const k = checkOf(c, checks);
        if (!k || k.clearance === null || !((Number(c.distance) || 0) < k.clearance / 1000)) continue;
        if (hit.has(clash.keyOf(Object.assign({}, c, { kind: 'intersection' })))) continue;
        out.push(Object.assign({}, c, { check: k.id }));
      }
      return out;
    }

    /**
     * The whole matrix between two models (or one against itself), or between the files of a federation: the classes of the matrix
     * that each has, the two runs, and the clashes sorted into their checks, as one result of the mode `matrix` with each check's count.
     * @param {{a?: string, b?: string, host?: string, files?: string[], within?: boolean, only?: {a?: any, b?: any}|null}} models the dataset ids and each side's conditions (P-1006), as in analysis/clash run @param {{onProgress?: Function, typesOf: (datasetId: string) => string[], distances?: Record<string, any>|null}} hooks
     * `typesOf` gives the IFC classes a model has; `distances` the model's own (checksWith)
     * @returns {Promise<any>}
     */
    async function run(models, hooks) {
      const all = Object.values(GROUPS).flat(); const checks = checksWith(hooks.distances);
      const typesOf = (id) => hooks.typesOf(id).filter((x) => all.includes(x));
      const federated = Array.isArray(models.files);
      const typesA = federated ? models.files.flatMap(typesOf) : typesOf(models.a);
      const typesB = federated ? typesA : typesOf(models.b);
      const tolerance = Math.min(...checks.map((k) => k.hard)) / 1000;
      const clearance = Math.max(...checks.map((k) => k.clearance || 0)) / 1000;
      const spec = Object.assign(models.only ? { only: models.only } : {}, federated ? { host: models.host, files: models.files, within: !!models.within, types: Object.fromEntries(models.files.map((id) => [id, typesOf(id)])) }
        : { a: { datasetId: models.a, types: typesA }, b: { datasetId: models.b, types: typesB } });
      if (!typesA.length || !typesB.length) return { spec: Object.assign({ mode: 'matrix', tolerance, clearance, distances: changedOf(checks) }, spec), clashes: [], files: [], pairs: 0, setA: 0, setB: 0, missing: 0, own: 0, joined: 0, inWhole: 0, inner: 0, folded: 0, widened: 0, layered: 0, seconds: 0, checks: checks.map((k) => ({ id: k.id, count: 0 })) };
      const hard = await clash.run(Object.assign({ mode: 'intersection', tolerance }, spec), { onProgress: hooks.onProgress });
      const near = await clash.run(Object.assign({ mode: 'clearance', clearance, spaces: false }, spec), { onProgress: hooks.onProgress });
      const clashes = sortInto(hard.clashes, near.clashes, checks);
      return {
        spec: Object.assign({ mode: 'matrix', tolerance, clearance, distances: changedOf(checks) }, spec), clashes, pairs: hard.pairs + near.pairs, setA: hard.setA, setB: hard.setB, files: hard.files,
        missing: Math.max(hard.missing || 0, near.missing || 0), parted: Math.max(hard.parted || 0, near.parted || 0), own: Math.max(hard.own || 0, near.own || 0), joined: Math.max(hard.joined || 0, near.joined || 0), inWhole: Math.max(hard.inWhole || 0, near.inWhole || 0), inner: Math.max(hard.inner || 0, near.inner || 0), folded: Math.max(hard.folded || 0, near.folded || 0), widened: Math.max(hard.widened || 0, near.widened || 0), layered: Math.max(hard.layered || 0, near.layered || 0), seconds: Math.round(((hard.seconds || 0) + (near.seconds || 0)) * 10) / 10,
        checks: checks.concat(clashes.some((c) => c.check === SPACE) ? [{ id: SPACE }] : []).map((k) => ({ id: k.id, count: clashes.filter((c) => c.check === k.id).length })),
      };
    }

    /** The distances that are not the app's own, in short, so that a run with others is not compared with this one (analysis/clash-review signature). */
    const changedOf = (checks) => checks.filter((k, i) => k.hard !== CHECKS[i].hard || k.clearance !== CHECKS[i].clearance).map((k) => `${k.id} ${k.hard}/${k.clearance === null ? '' : k.clearance}`).join(', ');

    return { GROUPS, CHECKS, SPACE, checksWith, checkOf, sortInto, run };
  });
})();
