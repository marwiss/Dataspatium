// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A row or a grid of equal elements, read from where they stand (P-721). IFC has no place for a pattern, and the app writes no
 * property set of its own for one, so the pattern is found in the elements' placements each time: whatever program drew the row, it
 * can be given another number or another distance afterwards. `find` reads the pattern and `steps` says what the core's own steps
 * make of a change: what falls outside is deleted, what stays is moved and keeps its identity, and what is missing is copied.
 *
 * Points are in the storey's plane, in metres. The first element (the lowest x, then the lowest y) is the pattern's fixed corner.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/pattern', [], () => {
    /** Two places are the same within this many metres, and two axes parallel within this much. */
    const SAME = 0.005; const TURN = 1e-3;
    /** The most elements of one direction (the core's max_array). */
    const MAX = 200;
    const tidy = (v) => { const n = Math.round(v * 1e6) / 1e6; return n === 0 ? 0 : n; };
    const minus = (a, b) => a.map((v, i) => v - b[i]);
    const size = (v) => Math.hypot(...v);
    const near = (a, b) => size(minus(a, b)) <= SAME;

    /**
     * The pattern of elements. @param {Array<{id: any, p: number[], x?: number[], z?: number[]}>} items p: the origin; x, z: the axes
     * @returns {{error?: 'few'|'turned'|'same'|'none', even?: boolean, counts?: number[], steps?: number[][], ids?: any[][], p?: number[][][]}}
     *   counts and steps: one for a row, two for a grid; ids[j][i] and p[j][i]: the element and its place, i along the first step;
     *   even false: a row whose distances differ, steps then being their mean
     */
    function find(items) {
      if (items.length < 2) return { error: 'few' };
      for (const key of ['x', 'z']) if (items.some((it) => it[key] && items[0][key] && size(minus(it[key], items[0][key])) > TURN)) return { error: 'turned' };
      const list = items.slice().sort((a, b) => (Math.abs(a.p[0] - b.p[0]) > SAME ? a.p[0] - b.p[0] : Math.abs(a.p[1] - b.p[1]) > SAME ? a.p[1] - b.p[1] : a.p[2] - b.p[2]));
      const o = list[0].p;
      const far = list.reduce((m, it) => (size(minus(it.p, o)) > size(minus(m.p, o)) ? it : m), list[0]);
      const whole = size(minus(far.p, o));
      if (whole <= SAME) return { error: 'same' };
      const u = minus(far.p, o).map((v) => v / whole);
      const along = (p) => minus(p, o).reduce((s, v, i) => s + v * u[i], 0);
      if (list.every((it) => near(it.p, o.map((v, i) => v + u[i] * along(it.p))))) {
        const row = list.slice().sort((a, b) => along(a.p) - along(b.p));
        if (row.some((it, i) => i && along(it.p) - along(row[i - 1].p) <= SAME)) return { error: 'same' };
        const step = u.map((v) => tidy(v * whole / (row.length - 1)));
        return { even: row.every((it, i) => near(it.p, o.map((v, k) => v + step[k] * i))), counts: [row.length], steps: [step], ids: [row.map((it) => it.id)], p: [row.map((it) => it.p)] };
      }
      // A grid, square or skew: seen from its corner, the elements of the two edges lie in the outermost directions.
      if (list.some((it) => Math.abs(it.p[2] - o[2]) > SAME)) return { error: 'none' };
      const others = list.slice(1).map((it) => ({ d: minus(it.p, o), a: Math.atan2(it.p[1] - o[1], it.p[0] - o[0]) }));
      const edge = (a) => others.filter((it) => Math.abs(Math.sin(it.a - a) * size(it.d)) <= SAME && Math.cos(it.a - a) > 0).sort((x, y) => size(x.d) - size(y.d));
      const angles = others.map((it) => it.a);
      const [e1, e2] = [edge(Math.min(...angles)), edge(Math.max(...angles))];
      const [m, n] = [e1.length + 1, e2.length + 1];
      if (m * n !== list.length) return { error: 'none' };
      const a = e1[e1.length - 1].d.map((v) => v / (m - 1)); const b = e2[e2.length - 1].d.map((v) => v / (n - 1));
      const det = a[0] * b[1] - a[1] * b[0];
      if (Math.abs(det) < SAME * SAME) return { error: 'none' };
      const ids = Array.from({ length: n }, () => new Array(m)); const p = Array.from({ length: n }, () => new Array(m));
      for (const it of list) {
        const d = minus(it.p, o);
        const i = Math.round((d[0] * b[1] - d[1] * b[0]) / det); const j = Math.round((a[0] * d[1] - a[1] * d[0]) / det);
        if (i < 0 || i >= m || j < 0 || j >= n || p[j][i] || !near(it.p, o.map((v, k) => v + a[k] * i + b[k] * j))) return { error: 'none' };
        ids[j][i] = it.id; p[j][i] = it.p;
      }
      return { even: true, counts: [m, n], steps: [a.map(tidy), b.map(tidy)], ids, p };
    }

    /**
     * What a change of a pattern takes, in the core's own steps. The copies of the second direction take the refs the first made.
     * @param {any} was find's answer @param {{counts: number[], spacing: number[]}} want the number and the distance per direction
     * @param {number} [maxIds] the most elements of a step
     * @returns {{error?: 'count'|'spacing', moved: number, removed: number, added: number, steps: Array<(refs: string[][]) => {tool: string, args: any}>}}
     */
    function steps(was, want, maxIds = 500) {
      const out = { moved: 0, removed: 0, added: 0, steps: /** @type {any[]} */ ([]) };
      if (want.counts.some((c) => !Number.isInteger(c) || c < 1 || c > MAX) || want.counts.length !== was.counts.length) return Object.assign(out, { error: /** @type {'count'} */ ('count') });
      if (want.spacing.some((v) => !(v > SAME) || v > 1e5)) return Object.assign(out, { error: /** @type {'spacing'} */ ('spacing') });
      const [m, n] = [was.counts[0], was.counts[1] || 1]; const [m2, n2] = [want.counts[0], want.counts[1] || 1];
      const vec = was.steps.map((s, k) => s.map((v) => v * want.spacing[k] / size(s))); const a = vec[0]; const b = vec[1] || [0, 0, 0];
      const o = was.p[0][0]; const gone = []; const moves = new Map();
      for (let j = 0; j < n; j++) for (let i = 0; i < m; i++) {
        if (i >= m2 || j >= n2) { gone.push(was.ids[j][i]); continue; }
        const d = o.map((v, k) => tidy(v + a[k] * i + b[k] * j - was.p[j][i][k]));
        if (size(d) <= 1e-4) continue;
        const key = d.join(); if (!moves.has(key)) moves.set(key, { d, ids: [] }); moves.get(key).ids.push(was.ids[j][i]);
      }
      const slices = (ids) => Array.from({ length: Math.ceil(ids.length / maxIds) }, (_, k) => ids.slice(k * maxIds, (k + 1) * maxIds));
      for (const ids of slices(gone)) out.steps.push(() => ({ tool: 'delete_elements', args: { ids, confirm: true } }));
      for (const { d, ids } of moves.values()) { out.moved += ids.length; for (const part of slices(ids)) out.steps.push(() => ({ tool: 'transform_elements', args: { ids: part, dx: d[0], dy: d[1], dz: d[2] } })); }
      const [mm, nn] = [Math.min(m, m2), Math.min(n, n2)];
      const array = (idsOf, count, v) => out.steps.push((refs) => ({ tool: 'array_elements', args: { ids: idsOf(refs), count, dx: tidy(v[0]), dy: tidy(v[1]), dz: tidy(v[2]), assembly: null } }));
      let first = -1;
      if (m2 > m) { first = out.steps.length; array(() => was.ids.slice(0, nn).map((r) => r[m - 1]), m2 - m + 1, a); }
      if (n2 > n) {
        // The last row with its new elements; the core gives the copies' refs a whole column at a time.
        array((refs) => was.ids[n - 1].slice(0, mm).concat(first < 0 ? [] : Array.from({ length: m2 - m }, (_, k) => (refs[first] || [])[k * nn + nn - 1])), n2 - n + 1, b);
      }
      out.removed = gone.length; out.added = m2 * n2 - mm * nn;
      return out;
    }
    return { SAME, MAX, find, steps };
  });
})();
