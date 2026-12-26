// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Väglinje ur punkter (Väg 29): a table's points along a road or a track read, fitted to a line of straight lines, arcs and clothoids
 * (analysis/line-fit-core, in a worker) and given as the lists create_alignment takes, with how far each point stands from the line
 * (data/line-place on the finished line, not the fit's own reckoning). The points' heights are not used. Metres, radii + to the left.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/line-fit', ['analysis/line-fit-core', 'platform/worker-parts', 'platform/turns', 'data/alignment-draft', 'data/line-place', 'data/alignment', 'data/boreholes'], (core, workerParts, turns, drafts, linePlace, alignment, boreholes) => {
    /** What a column can be, and the names it goes by in Swedish, English and German. */
    const ROLES = {
      x: /^(x|e|east|easting|[öo]st|[öo]stlig|ostwert|rechtswert|x[ -]?koordinate?|x ?coordinate|sweref ?e)$/, y: /^(y|n|north|northing|nord|norr|nordlig|nordwert|hochwert|y[ -]?koordinate?|y ?coordinate|sweref ?n)$/,
      name: /^(punkt|punktnummer|punkt[ -]?nr|punkt ?id|nr|nummer|namn|id|point|point ?no|point ?id|number|name)$/,
    };
    const NEEDED = ['x', 'y'];
    const RAD = Math.PI / 180;
    const tidy = (v, n = 6) => Number(v.toFixed(n)) + 0;
    /** The columns by their names, '' for a role no column is named as. @param {string[]} names @returns {Record<string, string>} */
    function guess(names) {
      const out = {}; const taken = new Set(); const plain = (n) => String(n).trim().toLowerCase().replace(/[_.]/g, ' ').replace(/\s*[([].*$/, '').replace(/\s+/g, ' ').trim();
      for (const [role, re] of Object.entries(ROLES)) { const hit = names.find((n) => !taken.has(n) && re.test(plain(n))); out[role] = hit || ''; if (hit) taken.add(hit); }
      return out;
    }
    /**
     * The rows as points; a row without both coordinates is a fault, one without anything is passed over.
     * @param {Array<{row: number, x: any, y: any, name?: any}>} rows @returns {{points: Array<{row: number, name: string, x: number, y: number}>, faults: Array<{row: number, role: string}>}}
     */
    function read(rows) {
      const points = []; const faults = []; const empty = (v) => v === null || v === undefined || String(v).trim() === '';
      for (const r of rows) {
        if (NEEDED.every((k) => empty(r[k]))) continue;
        const [x, y] = NEEDED.map((k) => boreholes.numberOf(r[k])); const bad = !Number.isFinite(x) || x === null ? 'x' : !Number.isFinite(y) || y === null ? 'y' : '';
        if (bad) faults.push({ row: r.row, role: bad }); else points.push({ row: r.row, name: empty(r.name) ? '' : String(r.name).trim(), x: /** @type {number} */ (x), y: /** @type {number} */ (y) });
      }
      return { points, faults };
    }

    /**
     * The fit's elements as create_alignment's list; a transition between a bend to the left and one to the right is parted where it is straight.
     * `of` says which of the elements each came from. @param {any[]} elements the core's @returns {{horizontal: any[], of: number[]}}
     */
    function horizontalOf(elements) {
      const horizontal = []; const of = []; const add = (g, i) => { if (g.length < 0.001) return; horizontal.push(Object.assign(g, { length: tidy(g.length) })); of.push(i); };
      const radius = (k) => (Math.abs(k) > 1e-9 ? tidy(1 / k) : null);
      const bend = (length, k0, k1) => { const a = radius(k0); const b = radius(k1); return Object.assign({ type: 'clothoid', length }, a === null ? {} : { start_radius: a }, b === null ? {} : { end_radius: b }); };
      elements.forEach((g, i) => {
        if (g.type === 'line' || (g.type === 'arc' && radius(g.k0) === null)) add({ type: 'line', length: g.length }, i);
        else if (g.type === 'arc') add({ type: 'arc', length: g.length, start_radius: radius(g.k0) }, i);
        else if (g.k0 * g.k1 < 0) { const l = g.length * Math.abs(g.k0) / (Math.abs(g.k0) + Math.abs(g.k1)); add(bend(l, g.k0, 0), i); add(bend(g.length - l, 0, g.k1), i); }
        else add(bend(g.length, g.k0, g.k1), i);
      });
      return { horizontal, of };
    }

    /**
     * Fits a line to points. @param {Array<{row: number, name: string, x: number, y: number}>} points in the project's coordinates
     * @param {{accuracy?: number|null, transitions?: boolean, again?: any}} [o] accuracy: a point's in metres, null to reckon it; again: an answer whose `elements` are
     *   fitted again as they are divided, the radii kept where `fixed`
     * @returns {Promise<any>} {error} or {draft, line, elements, points, reordered, close, thinned, outliers, estimate, accuracy, middle, most, beyond}: a point {row, name, x, y,
     *   distance, station, offset, element, left} in the line's order, offset null beside its ends and `left` true when it had no part in the fit
     */
    async function run(points, o = {}) {
      const from = o.again || null;
      const got = await workerParts.compute('line-fit', core.source, core.name, Object.assign({ items: points.map((p) => ({ x: p.x, y: p.y })), accuracy: o.accuracy || null, transitions: o.transitions !== false },
        from ? { elements: from.elements.map((g) => ({ type: g.type, length: g.length, radius: g.type === 'arc' ? g.radius : null, fixed: !!g.fixed })), start: from.draft.start, direction: from.draft.direction * RAD, order: from.order } : {}));
      return got.error ? got : answer(points, got);
    }
    /**
     * How far points stand from a line, also one that was changed since it was fitted (ui/bearbeta/line-form). @param {any} line data/alignment's @param {any[]} points in the line's coordinates; `left`: had no part in the fit
     * @returns {Promise<{points: any[], middle: number|null, most: number|null, beyond: number}>} each point with `distance`, `station`, `offset` (null beside the line's ends) and `element`, the segment
     *   in plan; `middle` and `most` of those that had a part in it
     */
    async function deviationsOf(line, points) {
      const pace = turns.pace(); const out = []; const starts = line.plan.map((g) => g.from);
      for (const p of points) {
        const at = linePlace.placeOf(line, [p.x, p.y]); let k = 0; if (at) while (k + 1 < starts.length && at.distance >= starts[k + 1]) k++;
        out.push({ row: p.row, name: p.name, x: p.x, y: p.y, distance: at ? at.distance : null, station: at ? at.station : null, offset: at ? at.offset : null, element: at ? k : null, left: !!p.left });
        if (pace.due()) await pace.rest();
      }
      const offs = out.filter((p) => p.offset !== null && !p.left).map((p) => Math.abs(p.offset)).sort((a, b) => a - b);
      return { points: out, middle: offs.length ? offs[Math.floor(offs.length / 2)] : null, most: offs.length ? offs[offs.length - 1] : null, beyond: out.filter((p) => p.offset === null).length };
    }
    /** The answer out of the core's. @param {any[]} points @param {any} got */
    async function answer(points, got) {
      const { horizontal, of } = horizontalOf(got.elements); const draft = { start: got.start.map((v) => tidy(v)), direction: tidy(got.direction / RAD, 9), horizontal }; const line = drafts.lineOf(draft);
      const left = new Set(got.outliers.map((x) => x.index)); const off = await deviationsOf(line, got.order.map((i) => Object.assign({}, points[i], { left: left.has(i) }))); let at = 0;
      const elements = got.elements.map((g) => { const own = Object.assign({}, g, { from: at, radius: g.type === 'arc' && g.k0 ? 1 / g.k0 : null }); at += g.length; return own; });
      return Object.assign({}, got, { draft, line, elements }, off, { points: off.points.map((p) => Object.assign(p, { element: p.element === null ? null : of[p.element] })) });
    }

    const round = (v, d = 3) => (v === null || v === undefined || !Number.isFinite(v) ? null : Number(v.toFixed(d)));
    /** Every point as a row, in the line's order. @param {any} r run's @returns {{columns: any[], rows: any[][]}} */
    function tableOf(r) {
      const col = (key, type = 'number') => ({ name: D.t('linefit.col.' + key), type });
      return { columns: [col('row', 'integer'), col('name', 'text'), col('x'), col('y'), col('station', 'text'), col('offset'), col('element', 'integer'), col('used', 'boolean')],
        rows: r.points.map((p) => [p.row, p.name || null, round(p.x), round(p.y), p.station === null ? null : alignment.stationText(round(p.station) || 0), round(p.offset), p.element === null ? null : p.element + 1, !p.left]) };
    }
    return { ROLES, NEEDED, guess, read, horizontalOf, run, answer, deviationsOf, tableOf };
  });
})();
