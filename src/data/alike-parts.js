// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What the assemblies of one type (IfcElementAssemblyType) have that is unlike the one chosen (P-2446), before
 * update_alike_assemblies makes them like it: which parts it would add, move and change, and which only the copy has and would lose.
 * Nothing in IFC records which part is which or how a copy lies, so both are found as the core finds them: how the copy lies is the move,
 * turn or mirroring that lays the most parts on parts of the same kind, the way walls and doors run settling a tie; and a part's
 * counterpart is the same kind (class, type and name) in the same place, then the same class there, then the nearest of the same kind.
 * What the core leaves alone, names and property sets, is not compared, so a copy without a difference here is one it would leave as it is.
 * Read from the file shown (data/ifc-step's plan, structures and shapes, and data/ifc-details' likeness); nothing here draws or changes the model.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/alike-parts', ['data/model-wholes', 'data/flat-copy'], (wholes, flat) => {
    /** How far apart in metres two parts are in the same place, and two measures the same. */
    const NEAR = 0.02;
    /** How far a part may lie from its place, or a measure differ, and still be left as it is; the core's is a millimetre. */
    const SAME = 0.002;
    /**
     * @typedef {{id: number, cls: string, type: number|null, name: string, p: number[], z: number, way: number[]|null, size: number[], mark: string, stuff: string[], own: string, why?: string}} Part
     * p and z: its middle in metres of the world; way: how a wall, a door or a window runs, else null; size: its measures; mark: of its shape; stuff: its material, and how its layers lie; own: its class's own attributes; why: 'material' on a changed one that nothing else is unlike in
     */
    /**
     * Reads the parts of assemblies. @param {{read: any, plan: any, shapes: {places: Object<string, number[]>, marks: Object<string, string>}, types: any, like?: {stuff: any, own: any}}} facts read: the structures, plan: every storey's, types: {element: its type}
     * @returns {(id: number) => Part[]}
     */
    function reader(facts) {
      const ix = wholes.indexOf(facts.read); const seen = new Map(); const { places, marks } = facts.shapes; const like = facts.like || { stuff: {}, own: {} };
      for (const st of facts.plan.storeys || []) {
        const f = st.frame || { origin: [0, 0, 0], angle: 0 }; const c = Math.cos(f.angle); const s = Math.sin(f.angle);
        const way = (/** @type {number[]} */ v) => [c * v[0] - s * v[1], s * v[0] + c * v[1]]; const world = (/** @type {number[]} */ p) => { const v = way(p); return [v[0] + f.origin[0], v[1] + f.origin[1]]; };
        const put = (/** @type {number} */ id, /** @type {any} */ what) => { seen.set(id, Object.assign(seen.get(id) || {}, what)); };
        for (const x of st.outlines || []) if (x.rings && x.rings.length) { const ring = flat.open(x.rings[0]); put(x.id, { p: world(flat.middle(ring)), top: x.top, ring }); }
        for (const x of st.axes || []) {
          if (!/^IfcWall/i.test(x.type) || !x.pts || x.pts.length < 2) continue;
          const a = x.pts[0]; const b = x.pts[x.pts.length - 1]; const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; const was = seen.get(x.id) || {};
          // Across its line, corner to corner: a join with a wall beside it cuts its ends and not its thickness.
          const over = (was.ring || []).map((/** @type {number[]} */ q) => ((b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0])) / l); const wide = over.length ? Math.max(...over) - Math.min(...over) : 0;
          put(x.id, { p: world([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]), way: way([(b[0] - a[0]) / l, (b[1] - a[1]) / l]), size: [l, wide, was.top || 0] });
        }
        for (const v of st.voids || []) if (v.ring) put(v.id, { p: world(flat.middle(v.ring)), high: v.high || 0, low: v.low || 0 });
        for (const x of st.fills || []) {
          const e = [Math.cos(x.angle), Math.sin(x.angle)]; const v = (st.voids || []).find((/** @type {any} */ y) => y.id === x.void) || {};
          put(x.id, { p: world([x.origin[0] + (e[0] * x.width) / 2, x.origin[1] + (e[1] * x.width) / 2]), way: way(e), size: [x.width, v.low || 0, v.high || 0] });
        }
      }
      return (id) => wholes.within(ix, id).filter((x) => x !== id && ix.nodes[x] && !/^IfcElementAssembly$/i.test(ix.nodes[x].c) && !(/^IfcOpening/i.test(ix.nodes[x].c) && (ix.along.get(x) || []).length)).map((x) => {
        const n = ix.nodes[x]; const got = seen.get(x) || {}; const at = places[n.g] || [0, 0, 0, 1, 0, 0, 0, 0, 1]; const type = facts.types[x];
        return { id: x, cls: n.c, type: type === undefined ? null : type, name: n.n || '', p: got.p || at.slice(0, 2), z: at[2], way: got.way || null, size: got.size || [got.high || 0, got.low || 0], mark: got.size ? '' : marks[n.g] || '', stuff: like.stuff[x] || ['', ''], own: like.own[x] || '' };
      });
    }

    const kind = (/** @type {Part} */ x) => `${x.cls}|${x.type}|${x.name}`;
    /** @typedef {{mirror: boolean, u: number[], t: number[], up: number}} Move */
    const turned = (/** @type {Move} */ m, /** @type {number[]} */ v) => { const x = v[0]; const y = m.mirror ? -v[1] : v[1]; return [m.u[0] * x - m.u[1] * y, m.u[1] * x + m.u[0] * y]; };
    const moved = (/** @type {Move} */ m, /** @type {number[]} */ p) => { const v = turned(m, p); return [v[0] + m.t[0], v[1] + m.t[1]]; };
    const apart = (/** @type {Move} */ m, /** @type {Part} */ a, /** @type {Part} */ b) => { const p = moved(m, a.p); return Math.hypot(p[0] - b.p[0], p[1] - b.p[1], a.z + m.up - b.z); };
    /** A mirrored wall runs from the image of its end to that of its start; so does what stands in it. */
    const runs = (/** @type {Move} */ m, /** @type {Part} */ a, /** @type {Part} */ b) => { if (!a.way || !b.way) return false; const v = turned(m, a.way); const k = m.mirror ? -1 : 1; return Math.hypot(k * v[0] - b.way[0], k * v[1] - b.way[1]) < NEAR; };
    /** How the parts of one lie on those of another, or null when no two do. @param {Part[]} mine @param {Part[]} theirs @returns {Move|null} */
    function lies(mine, theirs) {
      const by = new Map(); for (const x of theirs) { const k = kind(x); by.set(k, (by.get(k) || []).concat([x])); }
      const list = mine.filter((x) => by.has(kind(x))).sort((a, b) => by.get(kind(a)).length - by.get(kind(b)).length).slice(0, 8);
      let best = /** @type {Move|null} */ (null); let score = [0, 0, 0, 0]; const tried = new Set();
      /** @param {Move} m */
      const weigh = (m) => {
        const key = [m.mirror, ...m.u.map((v) => v.toFixed(3)), ...m.t.map((v) => v.toFixed(2)), m.up.toFixed(2)].join(); if (tried.has(key)) return; tried.add(key);
        const used = new Set(); let hit = 0; let run = 0; let exact = 0;
        for (const a of mine) { const b = (by.get(kind(a)) || []).find((/** @type {Part} */ x) => !used.has(x.id) && apart(m, a, x) <= NEAR); if (b) { used.add(b.id); hit += 1; if (runs(m, a, b)) run += 1; if (apart(m, a, b) <= SAME) exact += 1; } }
        const now = [hit, run, exact, m.mirror ? 0 : 1]; const d = now.map((v, i) => v - score[i]).find((v) => v); if (d !== undefined && d > 0) { best = m; score = now; }
      };
      const from = (/** @type {Part} */ a, /** @type {Part} */ b, /** @type {boolean} */ mirror, /** @type {number[]} */ u) => { const m = { mirror, u, t: [0, 0], up: b.z - a.z }; const p = turned(m, a.p); m.t = [b.p[0] - p[0], b.p[1] - p[1]]; weigh(m); };
      list.forEach((a, i) => {
        for (const c of by.get(kind(a)).slice(0, 12)) {
          // One part that runs a way settles how the other lies by itself; two that are apart settle it for any kind.
          if (a.way && c.way) for (const mirror of [false, true]) { const w = mirror ? [-a.way[0], a.way[1]] : a.way; from(a, c, mirror, [c.way[0] * w[0] + c.way[1] * w[1], c.way[1] * w[0] - c.way[0] * w[1]]); }
          for (const b of list.slice(i + 1)) for (const d of by.get(kind(b)).slice(0, 12)) {
            const v = [b.p[0] - a.p[0], b.p[1] - a.p[1]]; const w = [d.p[0] - c.p[0], d.p[1] - c.p[1]]; const l = Math.hypot(v[0], v[1]); const k = Math.hypot(w[0], w[1]);
            if (l < 0.1 || Math.abs(l - k) > NEAR || Math.abs(d.z - c.z - b.z + a.z) > NEAR) continue;
            for (const mirror of [false, true]) { const y = mirror ? -v[1] : v[1]; from(a, c, mirror, [(w[0] * v[0] + w[1] * y) / (l * k), (w[1] * v[0] - w[0] * y) / (l * k)]); }
          }
        }
      });
      return best;
    }

    /**
     * How `theirs` is unlike `mine`. @param {Part[]} mine the parts of the one chosen @param {Part[]} theirs a copy's
     * @returns {{found: boolean, mirrored: boolean, same: number, added: Part[], moved: Part[], changed: Part[], lost: Part[], alike: boolean}} added: of the one chosen, the rest of the copy; found: false when no part of the one lies on the other's
     */
    function difference(mine, theirs) {
      const m = lies(mine, theirs);
      if (!m) return { found: false, mirrored: false, same: 0, added: mine.slice(), moved: [], changed: [], lost: theirs.slice(), alike: !mine.length && !theirs.length };
      let left = mine.slice(); let free = theirs.slice(); const pairs = /** @type {Array<[Part, Part, number]>} */ ([]);
      for (const [most, same] of /** @type {Array<[number, (a: Part, b: Part) => boolean]>} */ ([[NEAR, (a, b) => kind(a) === kind(b)], [NEAR, (a, b) => a.cls === b.cls], [Infinity, (a, b) => kind(a) === kind(b)]])) {
        const near = left.flatMap((a) => free.filter((b) => same(a, b)).map((b) => /** @type {[Part, Part, number]} */ ([a, b, apart(m, a, b)]))).filter((x) => x[2] <= most).sort((x, y) => x[2] - y[2]); const took = new Set();
        for (const x of near) if (!took.has(x[0]) && !took.has(x[1])) { took.add(x[0]); took.add(x[1]); pairs.push(x); }
        left = left.filter((x) => !took.has(x)); free = free.filter((x) => !took.has(x));
      }
      const shifted = []; const changed = []; let same = 0;
      for (const [a, b, d] of pairs) {
        const far = d > SAME || (a.way && b.way && !runs(m, a, b) && !(m.mirror && /^Ifc(Door|Window)/i.test(a.cls))); const other = a.size.some((v, i) => Math.abs(v - b.size[i]) > SAME);
        // The mirror image of a door has another type, and of a fixture another shape: neither says that somebody changed it.
        const look = !m.mirror && (a.type !== b.type || a.mark !== b.mark);
        // Mirrored, a door opens on the other side and the layers lie the other way: that is the mirroring and no change.
        const side = (/** @type {string} */ v) => (m.mirror ? v.replace(/LEFT|RIGHT/g, 'SIDE') : v); const own = side(a.own) !== side(b.own); const stuff = a.stuff[0] !== b.stuff[0] || (!m.mirror && a.stuff[1] !== b.stuff[1]);
        if (other || look || own) changed.push(b); else if (stuff && !far) changed.push(Object.assign({}, b, { why: 'material' })); else if (stuff) changed.push(b); else if (far) shifted.push(b); else same += 1;
      }
      return { found: true, mirrored: m.mirror, same, added: left, moved: shifted, changed, lost: free, alike: !left.length && !free.length && !shifted.length && !changed.length };
    }
    /**
     * Every other assembly of the type, compared with the one chosen. @param {any} facts reader's @param {number} id
     * @returns {Array<{id: number, name: string, storey: string} & ReturnType<typeof difference>>}
     */
    function compare(facts, id) {
      const ix = wholes.indexOf(facts.read); const parts = reader(facts); const mine = parts(id); const home = new Map((facts.read.structures.spatial || []).map((/** @type {number[]} */ [p, c]) => [c, p]));
      return wholes.alike(ix, id).map((x) => Object.assign({ id: x, name: (ix.nodes[x] && ix.nodes[x].n) || '', storey: ((ix.nodes[/** @type {any} */ (home.get(x))] || {}).n) || '' }, difference(mine, parts(x))));
    }
    return { reader, lies, difference, compare };
  });
})();
