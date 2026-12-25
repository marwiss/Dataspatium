// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The distance to the wall beside the wall chosen (P-542), as Revit's temporary dimensions: the clear measure between the faces of
 * two parallel walls on the storey, on each side of the one chosen, as a field beside its own tools; a measure typed moves the
 * chosen wall straight across (a transform_elements step), and the other stays. Steps of the change set not yet approved count.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/wall-gap', ['ui/base'], (base) => {
    const { h, t, i18n } = base;
    /** How far from parallel two walls may be (sine of the angle), and how long they must run beside each other, in metres. */
    const PARALLEL = 0.01; const BESIDE = 0.05;
    const tidy = (v) => Math.round(v * 1e6) / 1e6;
    const isWall = (type) => /^IfcWall/i.test(String(type || ''));
    /** The steps that move an element without turning or shaping it, and those that leave its place alone. */
    const STILL = /^(set_|assign|define_|create_|change_class|remove_|compute_|edit_type|manage_)/;

    /**
     * How far the change set has moved an element in the storey's plane; null when a step has turned, shaped or removed it.
     * @param {any[]} ops @param {any[]} ids the element by its STEP id and its GlobalId @returns {number[]|null}
     */
    function movedBy(ops, ids) {
      const named = new Set(ids.filter((x) => x !== undefined && x !== null && x !== '').map(String));
      const out = [0, 0];
      for (const op of ops || []) {
        if (!op || ![].concat(op.ids || [], op.id === undefined ? [] : op.id, op.wall_id === undefined ? [] : op.wall_id).some((x) => named.has(String(x)))) continue;
        if (op.tool === 'transform_elements' && !op.angle) { out[0] += Number(op.dx) || 0; out[1] += Number(op.dy) || 0; } else if (!STILL.test(op.tool) && !(op.tool === 'edit_element' && !op.start && !op.end && op.thickness === undefined)) return null;
      }
      return out;
    }

    /**
     * The nearest parallel wall on each side of a wall, by the clear distance between their faces.
     * @param {{axes?: any[], outlines?: any[]}|null} plan the storey as data/ifc-step reads it @param {any} id @param {any[]} [ops] the change set's steps
     * @returns {Array<{side: number, gap: number, id: any, normal: number[], from: number[], to: number[]}>} side: 1 along the
     *   normal, −1 against it; from and to: where the measure is taken, on the two faces, in the storey's plane
     */
    function gaps(plan, id, ops) {
      const axisOf = (x) => { const a = ((plan && plan.axes) || []).find((o) => String(o.id) === String(x)); return a && !a.arc && a.pts && a.pts.length === 2 ? a.pts : null; };
      const guidOf = (x) => (((plan && plan.axes) || []).find((o) => String(o.id) === String(x)) || {}).guid;
      const pts = axisOf(id); const own = movedBy(ops || [], [id, guidOf(id)]);
      if (!pts || !own) return [];
      const l = Math.hypot(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]);
      if (!(l > 0)) return [];
      const u = [(pts[1][0] - pts[0][0]) / l, (pts[1][1] - pts[0][1]) / l]; const n = [-u[1], u[0]]; const o = pts[0];
      /** A wall's band seen along the chosen one: its reach along it and across it, moved as the steps move it. */
      const band = (x, by) => {
        const out = { a: Infinity, b: -Infinity, low: Infinity, high: -Infinity };
        for (const s of ((plan && plan.outlines) || []).filter((s) => String(s.id) === String(x) && isWall(s.type))) {
          for (const p of (s.rings || []).flat()) {
            const v = [p[0] + by[0] - o[0], p[1] + by[1] - o[1]]; const a = v[0] * u[0] + v[1] * u[1]; const c = v[0] * n[0] + v[1] * n[1];
            out.a = Math.min(out.a, a); out.b = Math.max(out.b, a); out.low = Math.min(out.low, c); out.high = Math.max(out.high, c);
          }
        }
        return out.b > out.a ? out : null;
      };
      const me = band(id, own);
      if (!me) return [];
      const best = /** @type {Record<string, any>} */ ({});
      for (const w of plan.axes || []) {
        if (String(w.id) === String(id) || !isWall(w.type)) continue;
        const q = axisOf(w.id); const by = q ? movedBy(ops || [], [w.id, w.guid]) : null;
        if (!q || !by) continue;
        const m = Math.hypot(q[1][0] - q[0][0], q[1][1] - q[0][1]);
        if (!(m > 0) || Math.abs((q[1][0] - q[0][0]) * u[1] - (q[1][1] - q[0][1]) * u[0]) / m > PARALLEL) continue;
        const it = band(w.id, by);
        if (!it) continue;
        const from = Math.max(me.a, it.a); const to = Math.min(me.b, it.b);
        if (to - from < BESIDE) continue;
        const side = it.low + it.high > me.low + me.high ? 1 : -1;
        const gap = side > 0 ? it.low - me.high : me.low - it.high;
        if (gap < -1e-6 || (best[side] && best[side].gap <= gap)) continue;
        const mid = (from + to) / 2; const at = (c) => [tidy(o[0] + u[0] * mid + n[0] * c), tidy(o[1] + u[1] * mid + n[1] * c)];
        best[side] = { side, gap: tidy(Math.max(0, gap)), id: w.id, normal: n, from: at(side > 0 ? me.high : me.low), to: at(side > 0 ? it.low : it.high) };
      }
      return [best[1], best[-1]].filter(Boolean);
    }
    /** The step's measures that make a gap the one typed. @param {{side: number, gap: number, normal: number[]}} g @param {number} value */
    const moveFor = (g, value) => ({ dx: tidy(g.normal[0] * g.side * (g.gap - value)), dy: tidy(g.normal[1] * g.side * (g.gap - value)), dz: 0 });

    /** The way from one point to another on the screen (or in the plane), as a word's key. @param {number[]} a @param {number[]} b @param {boolean} down y runs down
     * @param {boolean} [turned] a view in 3D, where up on the screen is no way in the plane: left or right only */
    function way(a, b, down, turned) { const x = b[0] - a[0]; const y = (b[1] - a[1]) * (down ? -1 : 1); return Math.abs(x) >= Math.abs(y) || (turned && Math.abs(x) > 1) ? (x < 0 ? 'left' : 'right') : y < 0 ? 'down' : 'up'; }

    /**
     * The fields of the wall chosen, one per side with a wall beside it; the measure shows in the view while its field has the focus.
     * @param {{one: any, plan: any, ops: any[], view: any, world: (q: number[]) => number[], num: (v: any) => number, move: (args: any) => boolean, redraw: () => void}} kit
     *   world: a point of the storey's plane in the model's coordinates; move: makes the transform_elements step
     * @returns {any[]}
     */
    function fields(kit) {
      const { one, view } = kit;
      if (!one || !isWall(one.type) || !one.axis || one.axis.length !== 2) return [];
      return gaps(kit.plan, one.id, kit.ops).map((g) => {
        const px = view && view.screenOf ? [view.screenOf(kit.world(g.from)), view.screenOf(kit.world(g.to))] : [null, null];
        const seen = px.every((p) => p && Number.isFinite(p[0]) && Number.isFinite(p[1])) && Math.hypot(px[1][0] - px[0][0], px[1][1] - px[0][1]) > 1;
        const key = seen ? way(/** @type {any} */ (px[0]), /** @type {any} */ (px[1]), true, !view.toPlan) : way(g.from, g.to, false);
        const input = /** @type {any} */ (h('dm-input', { label: t('model.edit.gap.' + key), inputmode: 'decimal', inline: '', value: i18n.formatNumber(Math.round(g.gap * 1000) / 1000), title: t('model.edit.gap.tip'), 'data-model-wall-gap': String(g.side), 'data-bar-overflow': '' }));
        input.addEventListener('focusin', () => { if (view && view.setSketch) view.setSketch({ lines: [[kit.world(g.from), kit.world(g.to)]], handles: [kit.world(g.from), kit.world(g.to)], labels: [{ at: kit.world([(g.from[0] + g.to[0]) / 2, (g.from[1] + g.to[1]) / 2]), text: t('model.edit.measure.dim', { value: i18n.formatNumber(Math.round(g.gap * 1000) / 1000) }) }] }); });
        input.addEventListener('focusout', () => kit.redraw());
        input.addEventListener('change', () => {
          const v = kit.num(input.value);
          if (!Number.isFinite(v) || v < 0) { input.error = t('model.edit.gap.wrong'); return; }
          input.error = '';
          const d = moveFor(g, v);
          if (Math.abs(d.dx) < 1e-6 && Math.abs(d.dy) < 1e-6) return;
          kit.move(Object.assign({ ids: [one.id] }, d));
        });
        return input;
      });
    }
    return { gaps, movedBy, moveFor, way, fields };
  });
})();
