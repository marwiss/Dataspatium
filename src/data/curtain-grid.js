// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A curtain wall's grid (P-296), read from its parts as data/ifc-shape gives them: IFC has no grid of its own for an IfcCurtainWall,
 * so the upright members make the vertical lines, the level ones the horizontal, and what stands between them are the panels. A
 * line moved, added or removed, and a panel given another plate type or made a door or a window, is one edit_curtain_wall step
 * (core 1.59.0), which changes the parts that meet the line; what stays keeps its GlobalId. The outer lines are the wall's own and
 * stay. What a moved line changes is worked out here too, for its sketch and for the grid while the step waits in Ändringar.
 * Pure; metres, `u` along the wall and `v` up.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/curtain-grid', ['data/shape-edit'], (shapes) => {
    /** A part meets a line within this, and the least a field keeps between two lines, in metres. */
    const TOL = 0.02; const LEAST = 0.05;
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const add = (a, b, k) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
    const tidy = (v) => Math.round(v * 1e6) / 1e6 || 0;
    const OTHER = { u: 'v', v: 'u' };
    const WAY = { u: 'vertical', v: 'horizontal' };
    /** Whether a step only moves lines of the grid, so that it can be told from the parts before the step is carried out. @param {any} op */
    const onlyMoves = (op) => op.tool === 'edit_curtain_wall' && !(op.panels || []).length && (op.lines || []).every((l) => l.line && !l.remove);

    /**
     * The grid as the change set leaves it, or why there is none: `u` and `v` its lines (each `at` its middle from the wall's start or
     * foot, `lo` and `hi` its sides, the `ids` of its members), `parts` with their place, `size` the wall's.
     * @param {any} facts @param {any[]} [ops] @returns {any}
     */
    function gridOf(facts, ops = []) {
      let g = asRead(facts, ops);
      for (const op of g.why ? [] : ops.filter((x) => onlyMoves(x) && [String(g.id), g.guid].includes(String(x.id)))) {
        for (const l of op.lines) {
          const d = l.direction === WAY.u ? 'u' : 'v'; const line = g[d][l.line - 1];
          const next = line ? move(g, d, l.line - 1, l.at - line.at) : null;
          if (!next || next.why) return { why: 'pending' };
          const to = new Map(next.changes.map((c) => [c.p.id, c.to]));
          g = asRead(facts, ops, to.size ? new Map(g.parts.map((p) => [p.id, to.get(p.id) || p.s])) : new Map(g.parts.map((p) => [p.id, p.s])));
          if (g.why) return g;
        }
      }
      return g;
    }
    /** The grid of the parts as the other steps leave them, or as `states` gives them. @param {any} facts @param {any[]} ops @param {Map<number, any>} [states] @returns {any} */
    function asRead(facts, ops, states) {
      const cw = facts && facts.curtain;
      if (!cw || !cw.parts.length) return { why: 'noparts' };
      const ids = new Set([cw.id, cw.guid].concat(cw.parts.flatMap((p) => [p.id, p.guid])).map(String));
      // Copies and parts taken away show first in the preview, and so does the whole moved.
      for (const op of ops) {
        const on = [op.id].concat(op.ids || []).filter((x) => x !== undefined && x !== null).map(String).filter((x) => ids.has(x));
        if (on.length && !onlyMoves(op) && (!['transform_elements', 'set_entity_attributes', 'set_attributes', 'set_properties'].includes(op.tool) || (op.tool === 'transform_elements' && on.some((x) => x === String(cw.id) || x === cw.guid)))) return { why: 'pending' };
      }
      const parts = [];
      for (const p of cw.parts) {
        const f = Object.assign({}, p, { plane: cw.plane, unit: facts.unit, layers: null, openings: 0 });
        const s = (states && states.get(p.id)) || shapes.prismOf(f, ops); const b = s && shapes.bodyLines(s);
        if (!b) return { why: 'irregular' };
        parts.push({ id: p.id, type: p.type, name: p.name, typeId: p.typeId, typeName: p.typeName, facts: f, s, pts: b.ring.concat(b.ring.map((q) => add(q, b.run, 1))), up: Math.abs(b.run[2]) > 0.999 * Math.hypot(b.run[0], b.run[1], b.run[2]), run: b.run });
      }
      const member = (p) => /^Ifc(Member|Beam|Column)/.test(p.type);
      const level = parts.find((p) => member(p) && !p.up && Math.abs(p.run[2]) < 1e-6);
      const place = cw.placement; let x = level ? level.run : place ? place.x : [1, 0, 0];
      const l = Math.hypot(x[0], x[1]);
      if (l < 1e-9) return { why: 'irregular' };
      x = [x[0] / l, x[1] / l, 0];
      if (place && dot(x, place.x) < 0) x = x.map((v) => -v || 0);
      const dirs = { u: x, v: [0, 0, 1] };
      const span = (p, d) => { const v = p.pts.map((q) => dot(q, d)); return [Math.min(...v), Math.max(...v)]; };
      for (const p of parts) { p.u = span(p, dirs.u); p.v = span(p, dirs.v); }
      const from = { u: Math.min(...parts.map((p) => p.u[0])), v: Math.min(...parts.map((p) => p.v[0])) };
      const to = { u: Math.max(...parts.map((p) => p.u[1])), v: Math.max(...parts.map((p) => p.v[1])) };
      for (const p of parts) {
        for (const d of ['u', 'v']) p[d] = p[d].map((v) => v - from[d]);
        p.role = !member(p) ? 'panel' : p.up ? 'u' : Math.abs(p.run[2]) < 1e-6 ? 'v' : p.u[1] - p.u[0] < p.v[1] - p.v[0] ? 'u' : 'v';
        delete p.pts;
      }
      const linesOf = (d) => {
        const out = [];
        for (const p of parts.filter((q) => q.role === d).sort((a, b) => a[d][0] - b[d][0])) {
          const at = (p[d][0] + p[d][1]) / 2; const last = out[out.length - 1];
          if (last && Math.abs(last.at - at) < TOL) { last.ids.push(p.id); last.lo = Math.min(last.lo, p[d][0]); last.hi = Math.max(last.hi, p[d][1]); } else out.push({ at, lo: p[d][0], hi: p[d][1], ids: [p.id] });
        }
        return out;
      };
      const mid = parts.reduce((m, p) => m + dot(p.s.frame.o, [-x[1], x[0], 0]) / parts.length, 0);
      return { why: '', id: cw.id, guid: cw.guid, name: cw.name, plane: cw.plane, dirs, origin: add(add([-x[1] * mid, x[0] * mid, 0], dirs.u, from.u), dirs.v, from.v), parts, u: linesOf('u'), v: linesOf('v'), size: [to.u - from.u, to.v - from.v], types: cw.types || [] };
    }

    /** A part with its extent along a direction from lo to hi, or null when its body does not take it. @returns {any} its new state */
    function resized(grid, p, d, lo, hi) {
      const s = p.s; const way = grid.dirs[d]; const [a, b] = p[d];
      const run = dot(shapes.turn(s.frame, s.dir), way);
      let next = null; let by = 0;
      if (Math.abs(run) > 0.9999) { if (s.lock.depth) return null; next = shapes.longer(s, tidy(hi - lo)); by = run > 0 ? lo - a : hi - b; }
      else {
        const at = s.profile && s.profile.at;
        const key = at ? ['x', 'y'].find((k) => Math.abs(dot(shapes.turn(s.frame, [at[k][0], at[k][1], 0]), way)) > 0.9999) : null;
        if (!key || s.profile.kind !== 'rectangle' || s.lock[key]) return null;
        next = shapes.given(s, key, hi - lo); by = (lo + hi - a - b) / 2;
      }
      next.frame = Object.assign({}, next.frame, { o: add(next.frame.o, way, by) });
      return next;
    }
    const shifted = (grid, p, d, by) => Object.assign({}, p.s, { frame: Object.assign({}, p.s.frame, { o: add(p.s.frame.o, grid.dirs[d], by) }) });

    /** The parts that meet a line from its low and from its high side, where one of its members stands. */
    function meeting(grid, d, line) {
      const own = grid.parts.filter((p) => line.ids.includes(p.id)); const c = OTHER[d];
      const beside = grid.parts.filter((p) => !line.ids.includes(p.id) && own.some((m) => Math.min(m[c][1], p[c][1]) - Math.max(m[c][0], p[c][0]) > 0.01));
      return { own, low: beside.filter((p) => p[d][0] < line.lo - TOL && p[d][1] > line.lo - TOL && p[d][1] < line.hi + TOL), high: beside.filter((p) => p[d][1] > line.hi + TOL && p[d][0] > line.lo - TOL && p[d][0] < line.hi + TOL) };
    }
    /** The step that changes the grid: only what is given. @param {any} grid @param {{lines?: any[], panels?: any[]}} what */
    const step = (grid, what) => [{ tool: 'edit_curtain_wall', args: Object.assign({ id: grid.id, lines: null, panels: null }, what) }];

    /**
     * A line moved by `by` metres, as far as its fields allow. @param {any} grid @param {'u'|'v'} d @param {number} i the line's place
     * @param {number} by @returns {{why: string, by: number, changes: any[], steps: any[]}}
     */
    function move(grid, d, i, by) {
      const line = grid[d][i]; const no = (why) => ({ why, by: 0, changes: [], steps: [] });
      if (!line || i <= 0 || i >= grid[d].length - 1) return no('outer');
      const { own, low, high } = meeting(grid, d, line);
      const least = Math.max(...low.map((p) => LEAST - (p[d][1] - p[d][0])), grid[d][i - 1].hi + LEAST - line.lo); const most = Math.min(...high.map((p) => p[d][1] - p[d][0] - LEAST), grid[d][i + 1].lo - LEAST - line.hi);
      const k = tidy(Math.min(Math.max(by, Math.min(least, 0)), Math.max(most, 0)));
      const changes = own.map((p) => ({ p, to: shifted(grid, p, d, k) })).concat(low.map((p) => ({ p, to: resized(grid, p, d, p[d][0], p[d][1] + k) })), high.map((p) => ({ p, to: resized(grid, p, d, p[d][0] + k, p[d][1]) })));
      if (changes.some((c) => !c.to)) return no('shared');
      return { why: '', by: k, changes, steps: k ? step(grid, { lines: [{ direction: WAY[d], line: i + 1, at: tidy(line.at + k), remove: null }] }) : [] };
    }
    /** A new line at a place between two others, its members as the nearest inner line's. @param {any} grid @param {'u'|'v'} d @param {number} at @returns {{why: string, steps: any[]}} */
    function insert(grid, d, at) {
      const no = (why) => ({ why, steps: [] }); const lines = grid[d];
      if (lines.length < 2 || !Number.isFinite(at)) return no('noparts');
      const inner = lines.length > 2 ? lines.slice(1, -1) : lines;
      const as = inner.reduce((m, l) => (Math.abs(l.at - at) < Math.abs(m.at - at) ? l : m)); const w = (as.hi - as.lo) / 2;
      if (lines.some((l) => at + w + LEAST > l.lo && at - w - LEAST < l.hi) || at < lines[0].lo || at > lines[lines.length - 1].hi) return no('close');
      return { why: '', steps: step(grid, { lines: [{ direction: WAY[d], line: null, at: tidy(at), remove: null }] }) };
    }
    /** An inner line taken away: the parts before it reach to the next line, and those after it go (remove: true). @param {any} grid @param {'u'|'v'} d @param {number} i @returns {{why: string, steps: any[]}} */
    function remove(grid, d, i) {
      const no = (why) => ({ why, steps: [] }); const line = grid[d][i];
      if (!line || i <= 0 || i >= grid[d].length - 1) return no('outer');
      return { why: '', steps: step(grid, { lines: [{ direction: WAY[d], line: i + 1, at: null, remove: true }] }) };
    }
    /**
     * A panel of another kind: a plate type of the model (its thickness with it, about the panel's middle), or a door or a window in
     * place. @param {any} grid @param {number} id @param {string} to a type's STEP id, or IfcDoor or IfcWindow @returns {{why: string, steps: any[]}}
     */
    function replace(grid, id, to) {
      const p = grid.parts.find((x) => x.id === id && x.role === 'panel');
      if (!p) return { why: 'noparts', steps: [] };
      const between = (d) => grid[d].findIndex((l, i) => i + 1 < grid[d].length && p[d][0] > l.at - TOL && p[d][1] < grid[d][i + 1].at + TOL) + 1;
      const bay = between('u'); const row = between('v');
      if (!bay || !row) return { why: 'irregular', steps: [] };
      const made = /^Ifc(Door|Window)$/.test(to);
      return { why: '', steps: step(grid, { panels: [{ bay, row, type: made ? null : Number(to), ifc_class: made ? to : null }] }) };
    }

    /** The inner lines' handles for the 3D view, as viz/shape-handles takes them. @param {any} grid */
    function handles(grid) {
      return ['u', 'v'].flatMap((d) => grid[d].map((line, i) => ({ line, i })).slice(1, -1).map(({ line, i }) => {
        const c = OTHER[d]; const half = grid.size[c === 'u' ? 0 : 1] / 2;
        // Beside the wall's middle, so that no two lie on each other where the lines cross.
        const on = grid[c].slice(0, -1).reduce((m, l, k) => { const at = (l.hi + grid[c][k + 1].lo) / 2; return Math.abs(at - half) < Math.abs(m - half) ? at : m; }, Infinity);
        return { key: `${d}:${i}`, at: add(add(grid.origin, grid.dirs[d], line.at), grid.dirs[c], Number.isFinite(on) ? on : half), axis: grid.dirs[d], field: d, value: line.at, gain: 1 };
      }));
    }
    /** The sketch of a line moved: the parts that change. @param {{changes: any[]}} next @returns {number[][][]} */
    const linesOf = (next) => next.changes.flatMap((c) => shapes.linesOf(c.to));
    return { gridOf, move, insert, remove, replace, handles, linesOf, LEAST };
  });
})();
