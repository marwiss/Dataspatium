// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What the steps of a change set leave almost done among a storey's slabs and rooms (P-1108), beside data/near-walls: a slab whose edge runs
 * just beside another slab's (data/near-shapes), and a room that lies open where a wall was deleted or made shorter. Only what the
 * steps touched is looked at. A wall gone between two rooms is data/room-parts' to tell of. Pure; metres in the storey's plane.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/near-floors', ['data/near-shapes'], (shapes) => {
    /** The widest gap between two slabs that is taken for a mistake, the share of the smaller one that two beside each other may have in common, and the least length that lies open (m). */
    const NEAR = 0.3; const SHARED = 0.1; const OPEN = 0.3;
    /** How close along a wall's line it is tried, and how far outside its faces a room is looked for (m). */
    const STEP = 0.05; const BESIDE = 0.1;
    const num = (/** @type {any} */ v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
    const tidy = (/** @type {number} */ v) => Math.round(v * 1e6) / 1e6 + 0;
    const far = (/** @type {number[]} */ a, /** @type {number[]} */ b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    const within = (/** @type {number[]} */ p, /** @type {number[][][]} */ rings) => { let on = false; for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > p[1]) !== (r[j][1] > p[1]) && p[0] < (r[j][0] - r[i][0]) * (p[1] - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) on = !on; return on; };
    const open = (/** @type {number[][]} */ r) => { const pts = r.map((p) => [num(p[0]), num(p[1])]); if (pts.length > 1 && far(pts[0], pts[pts.length - 1]) < 1e-9) pts.pop(); return pts; };
    const boxOf = (/** @type {number[][]} */ r) => [Math.min(...r.map((p) => p[0])), Math.min(...r.map((p) => p[1])), Math.max(...r.map((p) => p[0])), Math.max(...r.map((p) => p[1]))];
    const areaOf = (/** @type {number[][]} */ r) => Math.abs(r.reduce((n, p, i) => { const q = r[(i + 1) % r.length]; return n + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2;
    /** The area two outlines have in common, counted on a net. @param {number[][]} a @param {number[][]} b */
    function common(a, b) {
      const [p, q] = [boxOf(a), boxOf(b)]; const box = [Math.max(p[0], q[0]), Math.max(p[1], q[1]), Math.min(p[2], q[2]), Math.min(p[3], q[3])]; const N = 30; let n = 0;
      if (!(box[2] > box[0] && box[3] > box[1])) return 0;
      for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) { const at = [box[0] + (i + 0.5) * (box[2] - box[0]) / N, box[1] + (j + 0.5) * (box[3] - box[1]) / N]; if (within(at, [a]) && within(at, [b])) n++; }
      return n / (N * N) * (box[2] - box[0]) * (box[3] - box[1]);
    }

    /**
     * The slabs that nearly meet another, with the outline that lets them. @param {any[]} ops the change set's steps @param {any} plan the storey's (data/ifc-step)
     * @param {{taken?: number, own?: (id: string) => any, touched?: Set<string>, on?: (op: any) => boolean}} [o] taken: how many of the steps the plan has; own: the ref
     *   of an element the preview made; touched: the ids the preview made or changed; on: whether a step draws on this storey
     * @returns {Array<{key: string, to: any, name: string, other: string, gap: number, outline: number[][]|null}>}
     */
    function slabs(ops, plan, o = {}) {
      const own = o.own || (() => null); const on = o.on || (() => true); const roofs = new Set(((plan && plan.roofs) || []).flatMap((/** @type {any} */ x) => (x.parts || []).map(String))); const list = /** @type {any[]} */ ([]); const by = new Map();
      for (const x of (plan && plan.outlines) || []) {
        // The slabs of a roof or a stair go with their whole.
        if (!/^IfcSlab/i.test(String(x.type || '')) || x.whole !== undefined || roofs.has(String(x.id)) || !x.rings || !x.rings[0]) continue;
        const one = { to: own(String(x.id)) || x.id, name: x.name || '', ring: open(x.rings[0]), over: !!x.over, mine: !!(o.touched && o.touched.has(String(x.id))) }; list.push(one); for (const id of [x.id, x.guid, one.to]) if (id) by.set(String(id), one);
      }
      const names = new Map(ops.filter((op) => op.ref && op.name).map((op) => [String(op.ref), op.name])); const waiting = ops.slice(o.taken || 0);
      for (const op of waiting.length ? D.require('data/arc-outline').flat(D.require('ai/many-steps').each(waiting)) : []) {
        if (op.tool === 'create_slab' && op.ref && !op.part_of && Array.isArray(op.outline) && on(op)) { const one = { to: op.ref, name: op.name || '', ring: open(op.outline), over: num(op.top) >= 1.2, mine: true, arcs: !!op.arcs }; list.push(one); by.set(String(op.ref), one); continue; }
        for (const id of [].concat(op.ids || [], op.id === undefined || op.id === null ? [] : op.id)) {
          const one = by.get(String(id)); if (!one) continue;
          if (op.tool === 'edit_element') { if (Array.isArray(op.outline)) { one.ring = open(op.outline); one.mine = true; one.arcs = !!op.arcs; } } else if (op.tool === 'transform_elements') { one.ring = one.ring.map((/** @type {number[]} */ p) => [p[0] + num(op.dx), p[1] + num(op.dy)]); one.mine = true; } else if (/^(delete|rotate|mirror)_elements$|^split_slab$/.test(op.tool)) one.gone = true;
        }
      }
      const live = list.filter((x) => !x.gone && x.ring.length > 2); const seen = new Set(); const out = /** @type {any[]} */ ([]); const shape = (/** @type {number[][]} */ r) => ({ type: 'Polygon', coordinates: [r.concat([r[0]])] });
      for (const a of live.filter((x) => x.mine)) {
        const beside = live.filter((b) => b !== a && b.over === a.over && !seen.has([a.to, b.to].map(String).sort().join('|')) && common(a.ring, b.ring) <= SHARED * Math.min(areaOf(a.ring), areaOf(b.ring)));
        const got = shapes.find(shape(a.ring), beside.map((b, i) => ({ key: String(i), name: b.name, geometry: shape(b.ring) })), { least: NEAR }).filter((x) => x.gap <= NEAR)[0]; if (!got) continue;
        const b = beside[Number(got.key.replace('area:', ''))]; const key = [a.to, b.to].map(String).sort().join('|'); seen.add(key);
        out.push({ key: 'slab:' + key, to: a.to, name: a.name || names.get(String(a.to)) || '', other: b.name || names.get(String(b.to)) || '', gap: tidy(got.gap), outline: got.geometry && !a.arcs ? open(got.geometry.coordinates[0]).map((p) => p.map(tidy)) : null });
      }
      return out;
    }

    /** Whether the middle of a line has got a wall or a room separation line by a step. @param {number[][]} line @param {any[]} ops */
    function closed(line, ops) {
      const mid = [(line[0][0] + line[1][0]) / 2, (line[0][1] + line[1][1]) / 2];
      return ops.some((op) => /^create_(wall|separation_line)$/.test(op.tool) && Array.isArray(op.start) && Array.isArray(op.end) && off(mid, [op.start, op.end]) <= 0.3);
    }
    /** How far a point lies from a wall's line. @param {number[]} p @param {number[][]} pts @param {boolean} [on] from the line drawn on past its ends */
    function off(p, pts, on) {
      const [a, b] = pts; const d = [b[0] - a[0], b[1] - a[1]]; const l2 = d[0] * d[0] + d[1] * d[1]; const t = l2 ? ((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1]) / l2 : 0; const k = on ? t : Math.max(0, Math.min(1, t)); return far(p, [a[0] + k * d[0], a[1] + k * d[1]]);
    }
    /**
     * The rooms that lie open where a wall stood, from a plan without the steps. @param {any[]} ops @param {any} plan @param {any[]} walls data/wall-follow wallsOf's, with the steps done
     * @returns {Array<{key: string, id: any, name: string, length: number, line: number[][], ops: any[]}>} line: the wall's own where nothing stands now; ops: the steps that did it
     */
    function rooms(ops, plan, walls) {
      const list = ((plan && plan.outlines) || []).filter((/** @type {any} */ x) => /^IfcSpace$/i.test(String(x.type || '')) && x.rings && x.rings.length); const out = /** @type {any[]} */ ([]); if (!list.length) return out;
      const at = (/** @type {number[]} */ p) => list.find((/** @type {any} */ x) => within(p, x.rings)) || null;
      for (const w of walls) {
        if (!w.from || w.arc || w.odd) continue;
        const [a, b] = w.from; const l = far(a, b); if (!(l > 0)) continue;
        const u = [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; const along = (/** @type {number[]} */ p) => (p[0] - a[0]) * u[0] + (p[1] - a[1]) * u[1]; const aside = (/** @type {number[]} */ p) => Math.abs((p[0] - a[0]) * u[1] - (p[1] - a[1]) * u[0]);
        // A wall moved to another line takes its rooms along; only one gone, or shorter on its own line, leaves them open.
        if (!w.gone && w.pts.some((/** @type {number[]} */ p) => aside(p) > 0.02)) continue;
        const now = w.gone ? [0, 0] : w.pts.map(along).sort((/** @type {number} */ x, /** @type {number} */ y) => x - y);
        const others = walls.filter((m) => m !== w && !m.gone); const mine = ops.filter((op) => [].concat(op.ids || [], op.id === undefined || op.id === null ? [] : op.id).some((id) => String(id) === String(w.id) || (w.guid && String(id) === w.guid)));
        // What a wall moved to another line has passed over is no longer the room it was: the outside, or the room beyond that wall (G471).
        const passed = others.filter((m) => m.from && !m.arc && !m.odd && m.pts.length === 2 && m.pts.some((/** @type {number[]} */ q) => off(q, m.from, true) > 0.02));
        const since = (/** @type {any} */ room, /** @type {number[]} */ q) => {
          const m = room && passed.find((x) => within(q, [[x.from[0], x.from[1], x.pts[1], x.pts[0]]])); if (!m) return room;
          const [c, d] = m.from; const k = far(c, d) || 1; const side = [-(d[1] - c[1]) / k, (d[0] - c[0]) / k]; const over = (q[0] - c[0]) * side[0] + (q[1] - c[1]) * side[1];
          const beyond = (m.high - m.low) / 2 + BESIDE; return at([0, 1].map((i) => q[i] - side[i] * (over + Math.sign(over) * beyond)));
        };
        const free = (/** @type {number} */ s) => {
          if (!w.gone && s >= now[0] && s <= now[1]) return null;
          const p = [a[0] + u[0] * s, a[1] + u[1] * s]; if (others.some((m) => off(p, m.pts) <= (m.high - m.low) / 2 + 0.02)) return null;
          const [left, right] = [w.high + BESIDE, w.low - BESIDE].map((c) => { const q = [p[0] - u[1] * c, p[1] + u[0] * c]; return since(at(q), q); });
          if (left && right && (w.gone || left === right)) return null;
          return left || right;
        };
        let run = /** @type {any} */ (null); const n = Math.ceil(l / STEP);
        const end = () => {
          if (run && run.to - run.from >= OPEN) {
            // From wall to wall: the corner's own half thickness belongs to the line too.
            const s0 = !w.gone && Math.abs(run.from - now[1]) < 0.5 ? now[1] : run.from < 0.5 ? 0 : run.from; const s1 = !w.gone && Math.abs(run.to - now[0]) < 0.5 ? now[0] : l - run.to < 0.5 ? l : run.to;
            const line = [s0, s1].map((s) => [tidy(a[0] + u[0] * s), tidy(a[1] + u[1] * s)]);
            // A corner rounded: the curved wall that begins where this one was cut closes the room.
            const bent = others.some((m) => m.arc && !m.from && m.pts.some((/** @type {number[]} */ p) => line.some((q) => far(p, q) <= w.high - w.low + 0.05)));
            if (!bent && !closed(line, ops)) out.push({ key: `room:${run.room.id}:${w.id}:${out.length}`, id: run.room.id, name: [run.room.name, run.room.called].map((x) => String(x || '').trim()).filter((x, i, all) => x && all.indexOf(x) === i).join(' '), length: tidy(run.to - run.from), line, ops: mine });
          }
          run = null;
        };
        for (let i = 0; i <= n; i++) { const s = Math.min(l, i * STEP); const room = free(s); if (run && room !== run.room) end(); if (room) { if (!run) run = { room, from: s, to: s }; run.to = s; } }
        end();
      }
      return out;
    }
    return { slabs, rooms, closed };
  });
})();
