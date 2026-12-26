// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Surveyed points and areas (P-2528), without the page: the names of a row of points counted up from the first, a ring of points as the
 * flat faces that create_annotation takes, a table's rows as points, and the steps that write them. A point with a name of its own is an
 * IfcAnnotation of its own, since IFC has no name for a point; they are held together by an IfcGroup. Metres.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/survey', ['data/mesh-model', 'data/boreholes', 'analysis/line-fit', 'ai/model-ops', 'ai/many-steps'], (meshModel, boreholes, lineFit, catalogue, many) => {
    const LIMITS = catalogue.LIMITS;
    /** What a column can be: a line's, and the height. */
    const HEIGHT = /^(z|h|höjd|hojd|höjd z|nivå|niva|plushöjd|höhe|hoehe|höhe z|nhn|height|level|elevation|elev|z[ -]?koordinate?|z ?coordinate|rh ?2000)$/;
    const ROLES = ['name', 'x', 'y', 'z']; const NEEDED = ['x', 'y', 'z'];
    /** How far a corner may lie from its face's plane; half of what the core allows (FACE_FLAT). */
    const FLAT = 0.0005;
    const tidy = (/** @type {number} */ v) => Math.round(v * 1e6) / 1e6 + 0;

    /** The name of the point i places after one named `first`: its last number counted up, or a number put after it; '' without a name. @param {string} first @param {number} i */
    function named(first, i) {
      const s = String(first || '').trim(); if (!s) return '';
      return /\d{1,9}$/.test(s) ? s.replace(/\d{1,9}$/, (d) => String(Number(d) + i).padStart(d.length, '0')) : s + (i + 1);
    }
    /** Whether a ring in plan crosses itself. @param {number[][]} ring */
    function crossed(ring) {
      const side = (/** @type {number[]} */ p, /** @type {number[]} */ q, /** @type {number[]} */ r) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])); const n = ring.length;
      for (let i = 0; i < n; i++) for (let j = i + 2; j < n; j++) {
        if (!i && j === n - 1) continue;
        const [a, b, c, d] = [ring[i], ring[(i + 1) % n], ring[j], ring[(j + 1) % n]]; if (side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0) return true;
      }
      return false;
    }
    /** Whether the points of a ring lie in one plane. @param {number[][]} ring */
    function flat(ring) {
      const n = [0, 0, 0]; const m = [0, 1, 2].map((k) => ring.reduce((sum, p) => sum + p[k], 0) / ring.length);
      ring.forEach((p, i) => { const q = ring[(i + 1) % ring.length]; for (let k = 0; k < 3; k++) { const [a, b] = [(k + 1) % 3, (k + 2) % 3]; n[k] += (p[a] - m[a]) * (q[b] - m[b]) - (p[b] - m[b]) * (q[a] - m[a]); } });
      const l = Math.hypot(...n) || 1; return ring.every((p) => Math.abs(n.reduce((sum, v, k) => sum + v / l * (p[k] - m[k]), 0)) <= FLAT);
    }
    /** A ring [x, y, z] as faces the core takes: itself when it is flat and has corners few enough, else its triangles. @param {number[][]} ring @returns {number[][][]} */
    function facesOf(ring) {
      const own = ring.map((p) => p.map(tidy)); if (own.length <= LIMITS.max_outline && flat(own)) return [own];
      const idx = meshModel.triangulate([own.map((p) => [p[0], p[1], 0])]); const out = [];
      for (let i = 0; i + 2 < idx.length; i += 3) out.push([own[idx[i]], own[idx[i + 1]], own[idx[i + 2]]]);
      return out;
    }

    /** The columns by their names, '' for a role no column is named as. @param {string[]} names @returns {Record<string, string>} */
    function guess(names) {
      const out = lineFit.guess(names); const z = names.find((n) => !Object.values(out).includes(n) && HEIGHT.test(String(n).trim().toLowerCase().replace(/[_.]/g, ' ').replace(/\s*[([].*$/, '').replace(/\s+/g, ' ')));
      return { name: out.name || '', x: out.x || '', y: out.y || '', z: z || '' };
    }
    /**
     * A table's rows as points; one that lacks a coordinate or its height is a fault, one with nothing in them is passed over.
     * @param {Array<{row: number, name?: any, x: any, y: any, z: any}>} rows @returns {{points: Array<{row: number, name: string, at: number[]}>, faults: Array<{row: number, role: string}>}}
     */
    function read(rows) {
      const points = []; const faults = []; const empty = (/** @type {any} */ v) => v === null || v === undefined || String(v).trim() === '';
      for (const r of rows) {
        const own = /** @type {Record<string, any>} */ (r); if (NEEDED.every((k) => empty(own[k]))) continue;
        const at = NEEDED.map((k) => boreholes.numberOf(own[k])); const bad = at.findIndex((v) => v === null || !Number.isFinite(v));
        if (bad >= 0) faults.push({ row: r.row, role: NEEDED[bad] }); else points.push({ row: r.row, name: empty(r.name) ? '' : String(r.name).trim(), at });
      }
      return { points, faults };
    }

    /**
     * The steps that write points: one annotation of them all when none has a name of its own, else one of each with the points gathered in a group of the name.
     * @param {{name: string, what: string|null, element?: any, points: Array<{name: string, at: number[]}>, group?: any}} o group: the ref of a group of the name that the change set makes already
     * @returns {Array<{tool: string, args: any}>} for addAll
     */
    function stepsOf(o) {
      const common = { kind: 'survey', faces: null, element: o.element || null, description: null, object_type: o.what || null }; const at = (/** @type {{at: number[]}} */ p) => p.at.map(tidy);
      if (o.points.every((p) => !p.name)) return [{ tool: 'create_annotation', args: Object.assign({ name: o.name, points: o.points.map(at) }, common) }];
      const steps = /** @type {Array<{tool: string, args: any}>} */ (many.gather(o.points.map((p) => ({ tool: 'create_annotation', args: Object.assign({ name: p.name || o.name, points: [at(p)] }, common) }))));
      // What each step made, by its place: a step of many answers with a ref for each. Written again when the steps are made again.
      const made = /** @type {any[][]} */ ([]); const own = LIMITS.max_ids; let group = o.group || null;
      const hold = (/** @type {any[]} */ refs, /** @type {any[]} */ last) => { made[refs.length - 1] = last && last.length ? last : [refs[refs.length - 1]]; };
      const held = steps.map((step, i) => (i ? { tool: step.tool, args: (/** @type {any[]} */ refs, /** @type {any[]} */ last) => { hold(refs, last); return step.args; } } : step));
      for (let from = 0; from < o.points.length; from += own) {
        held.push({ tool: from || o.group ? 'set_group' : 'create_group', args: (/** @type {any[]} */ refs, /** @type {any[]} */ last) => {
          if (!from) hold(refs, last); else if (!o.group) group = refs[steps.length];
          const ids = made.slice(0, steps.length).flat().slice(from, from + own); return from || o.group ? { id: group, ids } : { name: o.name, ids, object_type: o.what || null };
        } });
      }
      return held;
    }
    return { ROLES, NEEDED, named, crossed, flat, facesOf, guess, read, stepsOf, tidy };
  });
})();
