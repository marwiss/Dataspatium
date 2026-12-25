// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What a change of type brought with it (P-987), read from the steps, the preview's report and the storeys' plans before and after
 * (data/ifc-step's plan): how many elements have another type, the openings in those walls that followed and those that did not, and
 * the rooms beside them whose area is another; and the doors and windows given another type or kind (swap_fill, P-1108), with how many of
 * their openings have another size. Pure.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/type-receipt', [], () => {
    /** The least change of area told, in square metres, and how far from a wall's outline a room beside it lies, in metres. */
    const LEAST = 0.005; const BESIDE = 0.6;
    /** Whether a step gives a door or window another type or kind, not only another way to open. */
    const swaps = (op) => op.tool === 'swap_fill' && !(op.operation && !op.type && !op.fill);
    const has = (ops) => (ops || []).some((op) => op.tool === 'change_type' || swaps(op));
    const ringArea = (ring) => Math.abs(ring.reduce((sum, p, i) => { const q = ring[(i + 1) % ring.length]; return sum + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2;
    const area = (rings) => rings.slice(1).reduce((sum, r) => sum - ringArea(r), ringArea(rings[0]));
    const boxOf = (pts) => pts.reduce((b, p) => [Math.min(b[0], p[0]), Math.min(b[1], p[1]), Math.max(b[2], p[0]), Math.max(b[3], p[1])], [Infinity, Infinity, -Infinity, -Infinity]);
    const beside = (a, b) => a[0] - BESIDE <= b[2] && b[0] - BESIDE <= a[2] && a[1] - BESIDE <= b[3] && b[1] - BESIDE <= a[3];

    /**
     * @param {any[]} ops the change set's steps @param {any} report the preview's @param {any} before the plan of the file as it is @param {any} after the preview's
     * @returns {{elements: number, openings: number, lost: number, rooms: Array<{id: number, name: string, from: number, to: number}>, fills: number, resized: number}|null} null when no step changes a type
     */
    function of(ops, report, before, after) {
      if (!has(ops)) return null;
      const made = new Set((report.created || []).map((r) => Number(r.id)));
      // A step names an element by its id, its GlobalId or, for one made by an earlier step, its ref.
      const known = new Map((report.created || []).concat(report.changed || []).flatMap((r) => [[String(r.guid), Number(r.id)], [String(r.ref || r.guid), Number(r.id)]]));
      const typed = new Set(); const swapped = new Set();
      ops.forEach((op, i) => {
        if (swaps(op)) swapped.add(known.has(String(op.id)) ? Number(known.get(String(op.id))) : Number(op.id));
        if (op.tool !== 'change_type') return;
        const step = (report.steps || []).find((x) => Number(x.step) === i + 1); const touched = step && step.changed ? new Set(step.changed.map(Number)) : null;
        // An element that had the type already is not touched by its step; one that an earlier step made is among the created.
        for (const raw of op.ids || []) { const id = known.has(String(raw)) ? Number(known.get(String(raw))) : Number(raw); if (Number.isFinite(id) && (!touched || touched.has(id) || made.has(id))) typed.add(id); }
      });
      const storeys = (plan) => (plan && plan.storeys) || [];
      const voids = (plan) => new Set(storeys(plan).flatMap((st) => (st.voids || []).filter((v) => typed.has(Number(v.wall))).map((v) => Number(v.id))));
      const was = voids(before); const now = voids(after);
      const old = new Map(storeys(before).flatMap((st) => st.outlines || []).filter((o) => /^IfcSpace$/i.test(o.type)).map((o) => [o.guid, area(o.rings)]));
      const rooms = [];
      for (const st of storeys(after)) {
        const walls = [...(st.outlines || []).filter((o) => typed.has(Number(o.id))).map((o) => boxOf(o.rings[0])), ...(st.axes || []).filter((x) => typed.has(Number(x.id))).map((x) => boxOf(x.pts))];
        if (!walls.length) continue;
        for (const o of st.outlines || []) {
          if (!/^IfcSpace$/i.test(o.type) || !old.has(o.guid)) continue;
          const from = Number(old.get(o.guid)); const to = area(o.rings);
          if (Math.abs(to - from) >= LEAST && walls.some((w) => beside(w, boxOf(o.rings[0])))) rooms.push({ id: Number(o.id), name: String(o.name || ''), from, to });
        }
      }
      // A door or window is named by itself or by its opening, and both keep their ids; one opening's step may be given twice.
      const holes = (plan) => new Map(storeys(plan).flatMap((st) => (st.voids || []).map((v) => [Number(v.id), [v.high - v.low, v.ring && v.ring.length ? ringArea(v.ring) : 0]])));
      const stands = new Map(storeys(after).flatMap((st) => (st.fills || []).filter((x) => x.void).map((x) => [Number(x.id), Number(x.void)])));
      const openings = new Set([...swapped].map((id) => stands.get(id) || id)); const [old0, new0] = [holes(before), holes(after)];
      const resized = [...openings].filter((id) => { const [a, b] = [old0.get(id), new0.get(id)]; return !!a && !!b && a.some((v, i) => Math.abs(v - b[i]) > 0.001); }).length;
      return { elements: typed.size, openings: now.size, lost: [...was].filter((id) => !now.has(id)).length, rooms, fills: openings.size, resized };
    }
    return { has, of };
  });
})();
