// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The way an upright drawing of a model looks (P-948; data/model-drawings, viz/model-sheets): a section or an elevation at any angle
 * to the model's axes. A view is told by the angle of its right (degrees counter-clockwise from the model's +X); it looks to the left
 * of that, so a section drawn along a line looks to the left of the way the line runs. `u` is the place along the right, `v` the
 * height and the depth is measured the way it looks, all from the model's origin. The four square views are data/model-elevations'
 * sides as they are; any other is the side −Y of the model turned back, so that everything which reads the meshes from a side serves
 * it too. The building's own direction is the one most of its walls' faces have, as an angle to the model's axes (`turnOf`). Pure.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/drawing-view', ['platform/turns'], (turns) => {
    const RAD = Math.PI / 180;
    /** The angle of each side's right, and of a section's before it is turned. */
    const SIDE_ANGLE = { '-y': 0, '+x': 90, '+y': 180, '-x': 270 };
    const AXIS_ANGLE = { y: 0, x: 90 };
    const SIDES = ['-y', '+x', '+y', '-x'];
    /** An angle this near a side's (degrees) is that side: 0.1 mm over 50 m. */
    const SQUARE = 1e-4;
    const r6 = (v) => Math.round(v * 1e6) / 1e6 || 0;
    /** An angle from 0 up to 360. */
    const whole = (a) => { const v = ((a % 360) + 360) % 360; return v > 360 - SQUARE ? 0 : v; };
    /** The turn within (-45, 45] that gives an angle from the nearest side, and that side. @param {number} angle @returns {{side: string, turn: number}} */
    function sideOf(angle) {
      const a = whole(angle); const k = Math.ceil((a - 45) / 90 - 1e-9); const turn = a - k * 90;
      return { side: SIDES[((k % 4) + 4) % 4], turn: Math.abs(turn) < SQUARE ? 0 : Math.round(turn * 1e4) / 1e4 };
    }

    /**
     * A view by the angle of its right. `side` and `model(toModel)` are what the readers of the meshes take; `project` gives a point of
     * the model as [u, v, depth] and `at3` the point back. @param {number} angle @param {boolean} free turned like any other though it is a side's: a plan's sides are no sides
     */
    function looking(angle, free) {
      const a = whole(angle); const near = sideOf(a); const square = near.turn === 0 && !free;
      const right = near.turn === 0 ? [[1, 0], [0, 1], [-1, 0], [0, -1]][SIDES.indexOf(near.side)] : [Math.cos(a * RAD), Math.sin(a * RAD)];
      const look = [-right[1] || 0, right[0]];
      const along = (p, d) => p[0] * d[0] + p[1] * d[1];
      const turned = (p) => [along(p, right), along(p, look), p[2]];
      return {
        angle: square ? SIDE_ANGLE[near.side] : a, square, side: square ? near.side : '-y', right, look,
        /** A point's place in the model as the side has it. @param {(x: number, y: number, z: number) => number[]} toModel */
        model: (toModel) => (square ? toModel : (x, y, z) => turned(toModel(x, y, z))),
        /** A point of the ground plan the same way. @type {((p: number[]) => number[])|null} */
        flat: square ? null : (p) => [along(p, right), along(p, look)],
        project: (p) => [along(p, right), p[2], along(p, look)],
        at3: (q, depth) => [q[0] * right[0] + depth * look[0], q[0] * right[1] + depth * look[1], q[1]],
        /** The camera's directions as IFC has them. */
        axis: [r6(look[0]), r6(look[1]), 0], ref: [r6(right[0]), r6(right[1]), 0],
      };
    }
    /** The view of a section or an elevation: the four square ones are the model's sides as they are. @param {number} angle */
    const viewOf = (angle) => looking(angle, false);
    /** The least and the most of a box along the way a view looks, or along its right. @param {{min: number[], max: number[]}} box @param {number[]} d */
    function reachOf(box, d) {
      const all = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([i, j]) => (i ? box.max[0] : box.min[0]) * d[0] + (j ? box.max[1] : box.min[1]) * d[1]);
      return [Math.min(...all), Math.max(...all)];
    }
    /** A drawing's own turn in degrees: the building's when it says so. @param {any} d @param {number} own */
    const turned = (d, own) => (d.turn === 'building' ? own || 0 : typeof d.turn === 'number' ? d.turn : 0);

    /** A plan's view from above (P-1033): its right turned as the drawing says, 0 along the model's axes. @param {any} d @param {number} [own] */
    const plan = (d, own = 0) => { const a = turned(d, own); return looking(a, sideOf(a).side !== SIDES[0]); };
    /**
     * What a person has put on a plan, moved along when the plan turns: the texts and the signs stay at their places in the model, and the part shown keeps
     * its middle and its size. @param {any} d a plan of data/model-drawings @param {number} from @param {number} to the plan's angle before and after @returns {any} what has changed
     */
    function movedPlan(d, from, to) {
      const [a, b] = [viewOf(from), viewOf(to)]; const at = (p) => { const m = a.at3([p[0], 0], p[1]); return [m[0] * b.right[0] + m[1] * b.right[1], m[0] * b.look[0] + m[1] * b.look[1]].map((v) => Math.round(v * 1e5) / 1e5 || 0); };
      const out = /** @type {any} */ ({});
      if (d.notes) out.notes = d.notes.map((x) => Object.assign({}, x, { at: at(x.at) }, x.to ? { to: at(x.to) } : {}));
      if (d.signs) out.signs = d.signs.map((x) => Object.assign({}, x, { points: x.points.map(at) }));
      if (d.crop && d.crop.every((v) => typeof v === 'number')) { const c = d.crop; const m = at([(c[0] + c[2]) / 2, (c[1] + c[3]) / 2]); const w = (c[2] - c[0]) / 2; const h = (c[3] - c[1]) / 2; out.crop = [m[0] - w, m[1] - h, m[0] + w, m[1] + h].map((v) => Math.round(v * 1000) / 1000); } else if (d.crop) out.crop = undefined;
      return out;
    }

    /** An elevation's view: its side, turned. @param {any} d a drawing of data/model-drawings @param {number} [own] the building's turn */
    const elevation = (d, own = 0) => viewOf(SIDE_ANGLE[d.side] + turned(d, own));
    /**
     * A section's view and how deep its cut lies: along its line when it has one, else along its axis at `at`, measured along the other
     * axis (the building's when it is turned), or through `middle`. @param {any} d @param {number} [own] @param {number[]} [middle] @returns {{view: any, near: number}}
     */
    function section(d, own = 0, middle = [0, 0]) {
      const back = d.flip ? 180 : 0;
      if (d.line) {
        const [a, b] = d.line; const view = viewOf(Math.atan2(b[1] - a[1], b[0] - a[0]) / RAD + back);
        // The middle of the line: its ends lie as deep but for the rounding.
        return { view, near: ((a[0] + b[0]) / 2) * view.look[0] + ((a[1] + b[1]) / 2) * view.look[1] };
      }
      const base = viewOf(AXIS_ANGLE[d.axis === 'x' ? 'x' : 'y'] + turned(d, own)); const sign = d.axis === 'x' ? -1 : 1;
      const at = typeof d.at === 'number' ? d.at * sign : middle[0] * base.look[0] + middle[1] * base.look[1];
      return back ? { view: viewOf(base.angle + 180), near: -at || 0 } : { view: base, near: at };
    }
    /** How a section's line lies: degrees counter-clockwise from the model's X, from 0 up to 180, whichever way it looks. @param {any} d @param {number} [own] the building's turn */
    function lineAngle(d, own = 0) {
      const a = d.line ? Math.atan2(d.line[1][1] - d.line[0][1], d.line[1][0] - d.line[0][0]) / RAD : AXIS_ANGLE[d.axis === 'x' ? 'x' : 'y'] + turned(d, own);
      const v = Math.round((((a % 180) + 180) % 180) * 1e4) / 1e4; return v >= 180 - SQUARE ? 0 : v;
    }
    /** A section's own angle to the model's X, to a tenth of a degree; null for one along an axis or the building, whose name needs none (P-1463). @param {any} d */
    function slantOf(d) { if (!d.line && typeof d.turn !== 'number') return null; const a = Math.round(lineAngle(d) * 10) / 10; return a % 90 ? a : null; }
    /**
     * A section turned to an angle (degrees, as lineAngle's), about the middle of its line, or about the point of its cut `along` its right: it still passes there
     * and looks the same way round (P-1463). @param {any} d @param {number} own @param {number} angle @param {number} [along] @returns {any} what has changed
     */
    function turnedTo(d, own, angle, along = 0) {
      const a = Math.round((((angle % 180) + 180) % 180) * 1e4) / 1e4; const mm = (v) => Math.round(v * 1000) / 1000 || 0;
      if (d.line) {
        const [p, q] = d.line; const was = Math.atan2(q[1] - p[1], q[0] - p[0]) / RAD; const by = ((((a - was) % 180) + 270) % 180) - 90;
        const half = Math.hypot(q[0] - p[0], q[1] - p[1]) / 2; const { right } = viewOf(was + by); const m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
        return { line: [-half, half].map((s) => [mm(m[0] + s * right[0]), mm(m[1] + s * right[1])]) };
      }
      const k = Math.floor((a + 45) / 90); const out = /** @type {any} */ ({ axis: k === 1 ? 'x' : 'y', turn: Math.round((a - k * 90) * 1e4) / 1e4 || undefined });
      if (typeof d.at === 'number') { const was = section(d, own); const now = section(Object.assign({}, d, out, { at: 0 })); out.at = mm(atOf(Object.assign({}, d, out), now.view.project(was.view.at3([along, 0], was.near))[2])); }
      return out;
    }
    /** The place of a point of the model on a drawing's plane, as its texts and signs have theirs. @param {any} d @param {number} [own] the building's turn @returns {(p: number[]) => number[]} */
    function planeOf(d, own = 0) {
      if (d.kind === 'plan' || d.kind === 'ceiling') return plan(d, own).flat || ((p) => [p[0], p[1]]);
      const view = d.kind === 'section' ? section(d, own).view : elevation(d, own); return (p) => view.project(p).slice(0, 2);
    }
    /** Where a section's `at` is for a cut so deep: the depth along the way its axis is measured. @param {any} d @param {number} near */
    const atOf = (d, near) => (near * (d.axis === 'x' ? -1 : 1) * (d.flip ? -1 : 1)) || 0;

    /**
     * A section's line on a plan within a box, from its left end to its right as it is seen; null when it does not meet it.
     * @param {any} view @param {number} near @param {number[]} b [x0, y0, x1, y1] @returns {number[][]|null}
     */
    function lineIn(view, near, b) {
      const p = [near * view.look[0], near * view.look[1]]; const d = view.right; let lo = -Infinity; let hi = Infinity;
      for (const k of [0, 1]) {
        if (Math.abs(d[k]) < 1e-9) { if (p[k] < b[k] || p[k] > b[k + 2]) return null; continue; }
        const f = (b[k] - p[k]) / d[k]; const g = (b[k + 2] - p[k]) / d[k]; lo = Math.max(lo, Math.min(f, g)); hi = Math.min(hi, Math.max(f, g));
      }
      return hi > lo ? [[p[0] + lo * d[0], p[1] + lo * d[1]], [p[0] + hi * d[0], p[1] + hi * d[1]]] : null;
    }
    /** The word for the way a view faces (its elevation's compass), with the model's north. @param {any} view @param {{rotation?: number}|null} [north] @returns {'n'|'e'|'s'|'w'} */
    function compassOf(view, north) {
      const bearing = whole(90 - (Math.atan2(-view.look[1], -view.look[0]) / RAD + (Number(north && north.rotation) || 0)));
      return /** @type {any} */ (['n', 'e', 's', 'w'][Math.round(bearing / 90) % 4]);
    }
    /** The way a view looks as an angle clockwise from the model's +Y. */
    const bearingOf = (view) => whole(Math.atan2(view.look[0], view.look[1]) / RAD);

    /**
     * How the building stands to the model's axes, in degrees within (-45, 45]: the direction most of the walls' upright faces have,
     * by their area. 0 when it stands along them, or when no direction has a third of the faces (a round house).
     * @param {any} meshes @param {number[]} ids the walls @param {(x: number, y: number, z: number) => number[]} toModel @returns {Promise<number>}
     */
    async function turnOf(meshes, ids, toModel) {
      const bins = new Float64Array(180); const faces = []; let total = 0; let since = 0; const pace = turns.pace();
      for (const id of ids) {
        const list = meshes.byElement.get(id) || [];
        for (let i = 0; i + 2 < list.length; i += 3) {
          const batch = meshes.batches[list[i]]; if (!batch || batch.points) continue;
          for (let k = list[i + 1]; k + 2 < list[i + 1] + list[i + 2]; k += 3) {
            if (++since >= 1000) { since = 0; if (pace.due()) await pace.rest(); }
            const [a, b, c] = [0, 1, 2].map((j) => { const v = batch.index[k + j] * 3; return toModel(batch.positions[v], batch.positions[v + 1], batch.positions[v + 2]); });
            const s = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]; const w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
            const n = [s[1] * w[2] - s[2] * w[1], s[2] * w[0] - s[0] * w[2], s[0] * w[1] - s[1] * w[0]]; const area = Math.hypot(n[0], n[1], n[2]);
            if (!(area > 1e-6) || Math.abs(n[2]) > 0.1 * area) continue;
            const at = ((Math.atan2(n[1], n[0]) / RAD) % 90 + 90) % 90; faces.push(at, area); bins[Math.min(179, Math.floor(at * 2))] += area; total += area;
          }
        }
      }
      if (!total) return 0;
      let best = 0; const round = (i) => bins[(i + 179) % 180] + bins[i] + bins[(i + 1) % 180];
      for (let i = 1; i < 180; i++) if (round(i) > round(best)) best = i;
      if (round(best) < total / 3) return 0;
      const mid = best / 2 + 0.25; let sum = 0; let weight = 0;
      for (let i = 0; i < faces.length; i += 2) { const off = ((faces[i] - mid + 135) % 90) - 45; if (Math.abs(off) <= 0.75) { sum += off * faces[i + 1]; weight += faces[i + 1]; } }
      const turn = sideOf(mid + sum / weight).turn;
      return Math.abs(turn) < 0.01 ? 0 : turn;
    }
    /**
     * A line drawn by hand, turned about its middle to the building's or the model's direction when it lies within `reach` degrees of
     * it. @param {number[][]} line @param {number} own the building's turn @returns {number[][]} to the centimetre, its ends to the millimetre when turned
     */
    function straightened(line, own, reach = 3) {
      const [a, b] = line; const angle = Math.atan2(b[1] - a[1], b[0] - a[0]) / RAD; const len = Math.hypot(b[0] - a[0], b[1] - a[1]) / 2;
      const off = [own || 0, 0].map((t) => { const k = Math.round((angle - t) / 90); return { to: t + k * 90, by: Math.abs(angle - t - k * 90) }; }).sort((x, y) => x.by - y.by)[0];
      if (off.by > reach) return line.map((p) => p.map((v) => Math.round(v * 100) / 100));
      const view = viewOf(off.to); const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2].map((v) => Math.round(v * 100) / 100);
      return [-len, len].map((s) => [m[0] + s * view.right[0], m[1] + s * view.right[1]].map((v) => Math.round(v * 1000) / 1000));
    }
    return { plan, planeOf, movedPlan, SIDE_ANGLE, sideOf, viewOf, reachOf, elevation, section, atOf, lineAngle, slantOf, turnedTo, lineIn, compassOf, bearingOf, turnOf, straightened };
  });
})();
