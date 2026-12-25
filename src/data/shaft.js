// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A shaft through several slabs (P-122): the slabs of the other storeys an outline drawn on one goes through. IFC has no element for
 * a shaft through slabs of its own, so each slab gets its own opening (create_slab_opening), the same in the world whatever the
 * storeys' planes. The slabs come from the storeys' plans (data/ifc-step's planOf) and from the change set's own create_slab steps.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/shaft', ['data/arc-outline'], (arcs) => {
    const frameOf = (x) => { const f = x && x.frame; return f && Array.isArray(f.origin) ? { x: Number(f.origin[0]) || 0, y: Number(f.origin[1]) || 0, angle: Number(f.angle) || 0 } : { x: 0, y: 0, angle: 0 }; };
    /** A point of one storey's plane in another's. @param {number[]} p @param {any} from @param {any} to */
    function carry(p, from, to) {
      const a = frameOf(from); const b = frameOf(to);
      const x = a.x + Math.cos(a.angle) * p[0] - Math.sin(a.angle) * p[1] - b.x; const y = a.y + Math.sin(a.angle) * p[0] + Math.cos(a.angle) * p[1] - b.y;
      const round = (v) => Math.round(v * 1e6) / 1e6 + 0;
      return [round(Math.cos(b.angle) * x + Math.sin(b.angle) * y), round(-Math.sin(b.angle) * x + Math.cos(b.angle) * y)];
    }
    const near = (p, a, b) => {
      const dx = b[0] - a[0]; const dy = b[1] - a[1]; const n = dx * dx + dy * dy;
      const k = n ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / n)) : 0;
      return Math.hypot(p[0] - a[0] - k * dx, p[1] - a[1] - k * dy) < 1e-4;
    };
    /** Whether a point is in a ring or on its edge. @param {number[]} p @param {number[][]} ring */
    function inside(p, ring) {
      let hit = false;
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const a = ring[i]; const b = ring[j];
        if (near(p, a, b)) return true;
        if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) hit = !hit;
      }
      return hit;
    }
    /** 'all' when every corner is in the ring, 'part' when the outlines meet, '' when they do not. @param {number[][]} outline @param {number[][]} ring */
    function covers(outline, ring) {
      const n = outline.filter((p) => inside(p, ring)).length;
      return n === outline.length ? 'all' : n || ring.some((p) => inside(p, outline)) ? 'part' : '';
    }
    /**
     * The other slabs a shaft goes through. @param {{storeys: Array<{key: string, elevation: number|null, building?: any, plan: any}>, ops?: any[],
     *   from: string, slab: number|string, outline: number[][], reach: 'up'|'down'|'all'}} input storeys: each with its plan ({frame,
     *   outlines}) or null; from: the key of the storey the outline is drawn on @returns {{steps: any[], part: string[], unread: string[]}}
     *   steps: create_slab_opening's arguments, from the lowest storey up; part: the storeys where a slab is only partly under the
     *   outline and so is left alone; unread: the storeys whose plan is not read
     */
    function through(input) {
      const out = { steps: [], part: [], unread: [] };
      const here = input.storeys.find((x) => x.key === input.from);
      if (!here) return out;
      const level = (x) => Number(x.elevation) || 0;
      const list = input.storeys.filter((x) => (x.building || null) === (here.building || null)
        && (input.reach === 'all' || x === here || (input.reach === 'up' ? level(x) > level(here) : level(x) < level(here)))).sort((a, b) => level(a) - level(b));
      for (const x of list) {
        const plan = x.plan || (x === here ? {} : null);
        const drawn = (input.ops || []).filter((op) => op.tool === 'create_slab' && op.ref && Array.isArray(op.outline) && op.storey === x.key).map((op) => ({ id: op.ref, ring: arcs.chords(op.outline) }));
        if (!plan && !drawn.length) { out.unread.push(x.key); continue; }
        const outline = arcs.mapped(input.outline, (p) => carry(p, (here.plan || here), (x.plan || x)));
        // A roof's slabs are parts of the roof (whole) and slope: the shaft stops under them.
        const slabs = ((plan && plan.outlines) || []).filter((o) => /^IfcSlab/i.test(String(o.type || '')) && (o.whole === undefined || o.whole === null) && Array.isArray(o.rings) && o.rings[0]).map((o) => ({ id: o.id, ring: o.rings[0] })).concat(drawn);
        for (const slab of slabs) {
          if (String(slab.id) === String(input.slab)) continue;
          const how = covers(arcs.chords(outline), slab.ring);
          if (how === 'all') out.steps.push({ slab_id: slab.id, outline, depth: null, side: null, name: null });
          else if (how === 'part' && !out.part.includes(x.key)) out.part.push(x.key);
        }
      }
      return out;
    }
    return { through, carry, covers };
  });
})();
