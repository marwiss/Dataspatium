// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What the rule library measures in a model's geometry (P-250; the rest it reads from properties in the wheel, `_ifc_rule_measures`):
 * the windows for escape and those near the floor, the distance from a door to a descending stair or ramp, parts that hang over where
 * one walks, charging points above the parking surface, walkways' slope and width, the distance to the places for vehicles, and what
 * guards against a fall: floor edges without a guard, a guard's height, openings and gap to the floor (drawn from the side on a
 * raster), handrails beside a ramp, the free height over a stair or a ramp and in rooms for communication; the height and floor of the
 * rooms people stay in, the windows of each and what stands before the largest, a dwelling's area and storage, the least distance
 * between the model's buildings, and the roads and places for the rescue service (P-1766). A property or
 * the element's name says which elements a rule is about: FireExit on a window or a door, IsExternal on a door, and for what IFC has
 * no class for the words in NAMES. `dataspatiumRuleGeometry` is a function without outer references that runs in a worker of its own
 * and that the tests call as it is; Z is up and all is in metres. It measures and judges nothing: data/rule-library has the limits.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;

  /**
   * @param {{rooms: boolean, items: Array<{id: number, kind: string, tag?: string, exit?: boolean, external?: boolean|null, safe?: boolean, passage?: boolean, ramp?: boolean, handrail?: boolean, stay?: boolean, living?: boolean, store?: boolean, home?: number, house?: number, pos: ArrayLike<number>, ix: ArrayLike<number>}>}} input
   *   `kind`: room, floor, roof, ground, stair, wall, rail (items with one id are one guard), door, window, glass (a pane of a curtain
   *   wall), over (a part that may hang), or other;
   *   `tag`: charge, walk, setdown, rescue, road, terrace or screen; of a room `stay`, `living` and `store` what it is for and `home` its
   *   dwelling; of a wall `house` its building
   * @returns {{windows: any[], doorstairs: any[], overhangs: any[], charging: any[], walks: any[], setdowns: any[], rescue: any[], openings: any[], drops: any[], guards: any[], rampsides: any[], stairclears: any[], passages: any[], stays: any[], workrooms: any[], homes: any[], dwellings: any[], gaps: any[], roads: any[], ladders: any[], terraces: any[], screens: any[]}}
   */
  function dataspatiumRuleGeometry(input) {
    const CELL = 2; const out = { windows: [], doorstairs: [], overhangs: [], charging: [], walks: [], setdowns: [], rescue: [], openings: [], drops: [], guards: [], rampsides: [], stairclears: [], passages: [], stays: [], workrooms: [], homes: [], dwellings: [], gaps: [], roads: [], ladders: [], terraces: [], screens: [] };
    const items = input.items.filter((it) => it.ix.length >= 3);
    if (!items.length) return out;
    const o = [items[0].pos[0], items[0].pos[1], items[0].pos[2]];
    const round = (v) => (v === null ? null : Math.round(v * 1000) / 1000);
    const els = items.map((it) => {
      const e = { id: it.id, kind: it.kind, tag: it.tag || '', exit: !!it.exit, external: it.external, safe: !!it.safe, passage: !!it.passage, ramp: !!it.ramp, handrail: !!it.handrail, stay: !!it.stay, work: !!it.work, living: !!it.living, store: !!it.store, home: it.home || 0, house: it.house || 0, lo: Infinity, hi: -Infinity, box: [Infinity, Infinity, -Infinity, -Infinity], tris: [] };
      for (let i = 0; i + 2 < it.ix.length; i += 3) {
        const p = [0, 1, 2].map((k) => { const at = it.ix[i + k] * 3; return [it.pos[at] - o[0], it.pos[at + 1] - o[1], it.pos[at + 2] - o[2]]; });
        for (const q of p) { e.lo = Math.min(e.lo, q[2]); e.hi = Math.max(e.hi, q[2]); e.box = [Math.min(e.box[0], q[0]), Math.min(e.box[1], q[1]), Math.max(e.box[2], q[0]), Math.max(e.box[3], q[1])]; }
        const u = [0, 1, 2].map((k) => p[1][k] - p[0][k]); const v = [0, 1, 2].map((k) => p[2][k] - p[0][k]);
        const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; const len = Math.hypot(n[0], n[1], n[2]);
        if (len > 1e-9) e.tris.push({ p, el: e, up: n[2] / len, area: len / 2, lo: Math.min(p[0][2], p[1][2], p[2][2]), hi: Math.max(p[0][2], p[1][2], p[2][2]) });
      }
      return e;
    }).filter((e) => e.tris.length);
    const grid = (want) => {
      const cells = new Map();
      for (const e of els) for (const t of e.tris) {
        if (!want(t, e)) continue;
        const xs = t.p.map((q) => q[0]); const ys = t.p.map((q) => q[1]);
        for (let x = Math.floor(Math.min(...xs) / CELL); x <= Math.floor(Math.max(...xs) / CELL); x++) {
          for (let y = Math.floor(Math.min(...ys) / CELL); y <= Math.floor(Math.max(...ys) / CELL); y++) { const key = x + ',' + y; const l = cells.get(key); if (l) l.push(t); else cells.set(key, [t]); }
        }
      }
      return (x, y) => cells.get(Math.floor(x / CELL) + ',' + Math.floor(y / CELL)) || [];
    };
    const side = (a, b, x, y) => (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]);
    const inside = (p, x, y) => {
      if (Math.abs(side(p[0], p[1], p[2][0], p[2][1])) < 1e-9) return false;
      const a = side(p[0], p[1], x, y); const b = side(p[1], p[2], x, y); const c = side(p[2], p[0], x, y);
      return (a >= -1e-9 && b >= -1e-9 && c >= -1e-9) || (a <= 1e-9 && b <= 1e-9 && c <= 1e-9);
    };
    const nearestOn = (a, b, x, y) => { const dx = b[0] - a[0]; const dy = b[1] - a[1]; const l = dx * dx + dy * dy; const s = l > 0 ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / l)) : 0; return [a[0] + s * dx, a[1] + s * dy]; };
    const surfaces = grid((t, e) => t.up > 0.7 && (e.kind === 'floor' || e.kind === 'roof' || e.kind === 'stair' || e.kind === 'ground'));
    const walls = grid((_t, e) => e.kind === 'wall'); const roomGrid = grid((t, e) => e.kind === 'room' && t.up > 0.7);
    /** A triangle's height at a point in it. */
    const heightAt = (p, x, y) => (side(p[1], p[2], x, y) * p[0][2] + side(p[2], p[0], x, y) * p[1][2] + side(p[0], p[1], x, y) * p[2][2]) / side(p[0], p[1], p[2][0], p[2][1]);
    /** The highest surface to walk on at a point that is not above z; null for none. */
    const support = (x, y, z) => {
      let best = null;
      for (const t of surfaces(x, y)) {
        if (t.lo > z || (best !== null && t.hi <= best) || !inside(t.p, x, y)) continue;
        const h = heightAt(t.p, x, y);
        if (h <= z && (best === null || h > best)) best = h;
      }
      return best;
    };
    const walled = (x, y, z) => walls(x, y).some((t) => z > t.el.lo && z < t.el.hi && inside(t.p, x, y));
    const inRoom = (x, y, z) => !input.rooms || roomGrid(x, y).some((t) => z > t.el.lo - 0.05 && z < t.el.hi + 0.05 && inside(t.p, x, y));
    const passages = grid((t, e) => e.kind === 'room' && !!e.passage && t.up > 0.7);
    const inPassage = (q, z) => passages(q[0], q[1]).some((t) => z > t.el.lo - 0.05 && z < t.el.hi + 0.05 && inside(t.p, q[0], q[1]));
    /**
     * Something flat that stands up, along its long direction in plan: its middle, its directions and its extent. The direction is the
     * one of its own edges that gives the least rectangle; the spread of its points leans with how a face is cut into triangles.
     */
    const flat = (e) => {
      const seen = new Map(); const turns = new Map();
      for (const t of e.tris) for (let k = 0; k < 3; k++) {
        const p = t.p[k]; const q = t.p[(k + 1) % 3]; seen.set(Math.round(p[0] * 1e4) + ',' + Math.round(p[1] * 1e4), p);
        if (Math.hypot(q[0] - p[0], q[1] - p[1]) < 0.02) continue;
        const v = Math.atan2(q[1] - p[1], q[0] - p[0]); const r = ((v % (Math.PI / 2)) + Math.PI / 2) % (Math.PI / 2); const key = Math.round(r * 720 / Math.PI) % 360; if (!turns.has(key)) turns.set(key, r);
      }
      const pts = Array.from(seen.values()); let sx = 0; let sy = 0; for (const p of pts) { sx += p[0]; sy += p[1]; } sx /= pts.length; sy /= pts.length;
      let ang = 0; let least = Infinity;
      for (const r of turns.size ? turns.values() : [0]) {
        const c = Math.cos(r); const d = Math.sin(r); let u0 = Infinity; let u1 = -Infinity; let v0 = Infinity; let v1 = -Infinity;
        for (const p of pts) { const u = p[0] * c + p[1] * d; const v = p[1] * c - p[0] * d; if (u < u0) u0 = u; if (u > u1) u1 = u; if (v < v0) v0 = v; if (v > v1) v1 = v; }
        const size = (u1 - u0 + 0.01) * (v1 - v0 + 0.01); if (size < least - 1e-9) { least = size; ang = u1 - u0 >= v1 - v0 ? r : r + Math.PI / 2; }
      }
      const ax = [Math.cos(ang), Math.sin(ang)]; const no = [-ax[1], ax[0]];
      const f = { a0: Infinity, a1: -Infinity, n0: Infinity, n1: -Infinity, at: (a, n) => [sx + ax[0] * a + no[0] * n, sy + ax[1] * a + no[1] * n], to: (x, y) => [(x - sx) * ax[0] + (y - sy) * ax[1], (x - sx) * no[0] + (y - sy) * no[1]], off: (x, y) => Math.abs((x - sx) * no[0] + (y - sy) * no[1]) };
      for (const p of pts) { const a = (p[0] - sx) * ax[0] + (p[1] - sy) * ax[1]; const b = (p[0] - sx) * no[0] + (p[1] - sy) * no[1]; f.a0 = Math.min(f.a0, a); f.a1 = Math.max(f.a1, a); f.n0 = Math.min(f.n0, b); f.n1 = Math.max(f.n1, b); }
      return f;
    };
    // The lowest level of the model, what one falls to where nothing is modelled outside.
    let base = null; for (const e of els) if (e.kind === 'floor' || e.kind === 'ground') for (const t of e.tris) if (t.up > 0.7 && (base === null || t.lo < base)) base = t.lo;

    // ---- the rooms people stay in, and each dwelling's floor and storage ----
    const lit = new Map(); const homes = new Map();
    for (const e of els) {
      if (e.kind !== 'room' || (!e.stay && !e.work && !e.home)) continue;
      let floor = 0; let volume = 0; const c = e.tris[0].p[0];
      for (const t of e.tris) {
        floor += t.area * Math.abs(t.up) / 2;
        const [p, q, r] = t.p.map((x) => [x[0] - c[0], x[1] - c[1], x[2] - c[2]]);
        volume += (p[0] * (q[1] * r[2] - q[2] * r[1]) + p[1] * (q[2] * r[0] - q[0] * r[2]) + p[2] * (q[0] * r[1] - q[1] * r[0])) / 6;
      }
      if (!(floor > 0.5)) continue;
      // The mean height, which is what counts under a sloping ceiling; the body's whole height when its faces do not close.
      const mean = Math.abs(volume) / floor; const tall = e.hi - e.lo;
      if (e.work) out.workrooms.push({ id: e.id, height: round(mean > 0.3 * tall && mean < tall ? mean : tall), floor: round(floor) });
      if (e.stay) { const r = { id: e.id, height: round(mean > 0.3 * tall && mean < tall ? mean : tall), floor: round(floor), living: e.living ? 1 : 0, sill: null, free: null, windows: 0 }; out.stays.push(r); lit.set(e, { r, size: 0 }); }
      if (e.home) { const h = homes.get(e.home) || { id: e.home, area: 0, store: 0, house: e.house, floors: [] }; h.area += floor; h.floors.push(e.lo); if (e.store) h.store += floor; homes.set(e.home, h); }
    }
    for (const h of homes.values()) out.homes.push({ id: h.id, area: round(h.area), store: round(h.store) });
    // How many dwellings of a building may be reached without a stair, at most: all where it has a lift, else those with a floor at the level of an outer door. What the way there is
    // like the model does not say. `lacking`: how many are short of a fifth of them, at most twenty (HBO § 54); `storey`: short of those on the storey that has the fewest (MBO § 50);
    // `share`: short of one of the first three and one of each eight more (LBauO RP § 51); null when no door is said to be an outer one.
    for (const house of new Set(Array.from(homes.values(), (h) => h.house))) {
      if (!house) continue; const all = Array.from(homes.values()).filter((h) => h.house === house); const sills = els.filter((e) => e.kind === 'door' && e.external === true && e.house === house).map((e) => e.lo); const lifted = (input.lifted || []).includes(house);
      const reach = lifted ? all.length : sills.length ? all.filter((h) => h.floors.some((z) => sills.some((s) => Math.abs(s - z) <= 0.3))).length : null; const need = Math.min(20, Math.ceil(all.length / 5 - 1e-9));
      const on = new Map(); for (const h of all) { const z = Math.min(...h.floors); const key = Array.from(on.keys()).find((k) => Math.abs(k - z) <= 1) ?? z; on.set(key, (on.get(key) || 0) + 1); }
      const fewest = Math.min(...on.values()); const short = (/** @type {number} */ n) => (reach === null ? null : Math.max(0, n - reach));
      out.dwellings.push({ id: house, homes: all.length, reach, need, lacking: short(need), storey: short(fewest), share: short(1 + Math.floor(Math.max(0, all.length - 3) / 8)) });
    }
    const stayed = grid((t, e) => e.kind === 'room' && e.stay && t.up > 0.7);
    /** The ground without a wall straight out from a window, metres, at most FREE: whatever the wall's height, as what is asked for is unbuilt ground. */
    const FREE = 60;
    const outlook = (f, s) => { const from = s > 0 ? f.n1 : f.n0; for (let d = 0.6; d < FREE; d += 0.1) { const q = f.at((f.a0 + f.a1) / 2, from + s * d); if (walls(q[0], q[1]).some((t) => !t.el.tag && inside(t.p, q[0], q[1]))) return round(d - 0.05); } return FREE; };

    // ---- windows and panes: over the higher of the two sides, and how far down the other is ----
    for (const e of els) {
      const door = e.kind === 'door' && e.external === true;  // a door to a balcony, or to nothing
      if (e.kind !== 'window' && e.kind !== 'glass' && !door) continue;
      const f = flat(e); const z = door ? e.lo + 0.3 : Math.max(e.lo + 0.05, e.hi - 0.5);
      const level = (s) => { for (let d = 0.1; d <= 1.01; d += 0.1) { const q = f.at((f.a0 + f.a1) / 2, s > 0 ? f.n1 + d : f.n0 - d); if (walled(q[0], q[1], (e.lo + e.hi) / 2)) continue; const h = support(q[0], q[1], z); if (h !== null) return h; } return null; };
      const got = [level(1), level(-1)]; const known = got.filter((h) => h !== null).sort((a, b) => b - a);
      const top = known.length ? known[0] : null; const other = known.length > 1 ? known[1] : base; const width = f.a1 - f.a0; const height = e.hi - e.lo;
      if (door) { if (top !== null && other !== null) out.openings.push({ id: e.id, sill: round(Math.max(0, e.lo - top)), fall: round(top - other) }); continue; }
      out.windows.push({ id: e.id, width: round(width), height: round(height), sum: round(width + height), sill: top === null ? null : round(Math.max(0, e.lo - top)),
        fall: top === null || other === null ? null : round(top - other), rise: top === null || other === null ? null : round(Math.max(0, e.lo - top) + top - other), exit: e.exit ? 1 : 0, safe: e.safe ? 1 : 0, pane: e.kind === 'glass' ? 1 : 0, passage: [f.n1 + 0.4, f.n0 - 0.4].some((n) => inPassage(f.at((f.a0 + f.a1) / 2, n), (e.lo + e.hi) / 2)) ? 1 : 0 });
      // The rooms the window gives light: its lowest edge over their floor, and what stands before the largest one of each.
      for (const s of [1, -1]) {
        const mid = (e.lo + e.hi) / 2; const q = f.at((f.a0 + f.a1) / 2, s > 0 ? f.n1 + 0.4 : f.n0 - 0.4); const hit = stayed(q[0], q[1]).find((t) => mid > t.el.lo - 0.05 && mid < t.el.hi + 0.3 && inside(t.p, q[0], q[1])); if (!hit) continue;
        const l = lit.get(hit.el); if (!l) continue;
        const sill = round(Math.max(0, e.lo - hit.el.lo)); l.r.windows += 1; if (l.r.sill === null || sill < l.r.sill) l.r.sill = sill;
        if (width * height > l.size) { l.size = width * height; l.r.free = outlook(f, -s); }
      }
      if (e.kind === 'window') out.openings.push({ id: e.id, sill: out.windows[out.windows.length - 1].sill, fall: out.windows[out.windows.length - 1].fall });
    }

    // ---- from a door to a stair or ramp that goes down from the door's level ----
    const REACH = 2.5; const flights = els.filter((e) => e.kind === 'stair').map((e) => ({ e, up: e.tris.filter((t) => t.up > 0.7) })).filter((s) => s.up.length).map((s) => { const hi = Math.max(...s.up.map((t) => t.hi)); const lo = Math.min(...s.up.map((t) => t.lo)); return { e: s.e, hi, lo, top: s.up.filter((t) => t.hi > hi - 0.25) }; });
    for (const e of els) {
      if (e.kind !== 'door') continue;
      let best = null; const f = flat(e); const pts = []; const n = Math.max(1, Math.ceil((f.a1 - f.a0) / 0.1));
      for (let i = 0; i <= n; i++) for (const b of [f.n0, f.n1]) pts.push(f.at(f.a0 + (f.a1 - f.a0) * i / n, b));
      for (const s of flights) {
        // A single step is the flight's own thickness: what matters is that its top is at the door's floor and that it leads down.
        if (Math.abs(s.hi - e.lo) > 0.25 || s.e.lo > e.lo - 0.05) continue;
        if (s.e.box[0] > e.box[2] + REACH || s.e.box[2] < e.box[0] - REACH || s.e.box[1] > e.box[3] + REACH || s.e.box[3] < e.box[1] - REACH) continue;
        for (const p of pts) for (const t of s.top) {
          const q = inside(t.p, p[0], p[1]) ? p : [nearestOn(t.p[0], t.p[1], p[0], p[1]), nearestOn(t.p[1], t.p[2], p[0], p[1]), nearestOn(t.p[2], t.p[0], p[0], p[1])].sort((a, b) => Math.hypot(a[0] - p[0], a[1] - p[1]) - Math.hypot(b[0] - p[0], b[1] - p[1]))[0];
          const d = Math.hypot(q[0] - p[0], q[1] - p[1]);
          if (d > REACH || (best !== null && d >= best)) continue;
          // A wall between them, apart from the door's own.
          let free = true; for (let k = 1; free && k * 0.05 < d; k++) { const x = p[0] + (q[0] - p[0]) * k * 0.05 / d; const y = p[1] + (q[1] - p[1]) * k * 0.05 / d; if (f.off(x, y) > 0.35 && walled(x, y, e.lo + 1)) free = false; }
          if (free) best = d;
        }
      }
      if (best !== null) out.doorstairs.push({ id: e.id, distance: round(best), exit: e.exit ? 1 : 0 });
    }

    // ---- what hangs over where one walks: the least free height under a part ----
    const HANG = 0.3; const SAMPLES = 400;
    /** Points spread over triangles, at most half a metre apart and at most SAMPLES in all. */
    const spread = (tris) => {
      const pts = [];
      for (const t of tris) {
        const n = Math.max(1, Math.min(40, Math.ceil(Math.max(...[0, 1, 2].map((k) => Math.hypot(t.p[k][0] - t.p[(k + 1) % 3][0], t.p[k][1] - t.p[(k + 1) % 3][1]))) / 0.5)));
        for (let i = 0; i < n; i++) for (let j = 0; i + j < n; j++) { const u = (i + 1 / 3) / n; const v = (j + 1 / 3) / n; const w = 1 - u - v; pts.push([0, 1, 2].map((k) => t.p[0][k] * w + t.p[1][k] * u + t.p[2][k] * v)); }
      }
      const step = Math.max(1, Math.ceil(pts.length / SAMPLES));
      return pts.filter((_p, i) => i % step === 0);
    };
    for (const e of els) {
      if (e.kind !== 'over') continue;
      let least = null;
      for (const [x, y, z] of spread(e.tris.filter((t) => t.up < -0.3))) {
        const h = support(x, y, z - HANG);
        if (h === null || (least !== null && z - h >= least) || walled(x, y, z) || !inRoom(x, y, h + 1)) continue;
        least = z - h;
      }
      if (least !== null) out.overhangs.push({ id: e.id, clear: round(least) });
    }

    // ---- the free height in the rooms one passes through; that over a stair's steps is analysis/stair-headroom's ----
    const covers = grid((t, e) => Math.abs(t.up) > 0.3 && (e.kind === 'floor' || e.kind === 'roof' || e.kind === 'stair' || e.kind === 'over'));
    /** The lowest thing over a point, from z and up; null for none. */
    const above = (x, y, z) => { let best = null; for (const t of covers(x, y)) { if (t.hi < z || (best !== null && t.lo >= best) || !inside(t.p, x, y)) continue; const h = heightAt(t.p, x, y); if (h >= z && (best === null || h < best)) best = h; } return best; };
    for (const e of els) if (e.kind === 'room' && e.passage) out.passages.push({ id: e.id, height: round(e.hi - e.lo) });

    // ---- the outer edges of a surface to walk on ----
    const edgesOf = (e) => {
      const seen = new Map(); const key = (p) => p.map((v) => Math.round(v * 1e3)).join(',');
      for (const t of e.tris) if (t.up > 0.7) for (let k = 0; k < 3; k++) { const a = t.p[k]; const b = t.p[(k + 1) % 3]; const id = [key(a), key(b)].sort().join('|'); if (seen.has(id)) seen.set(id, null); else seen.set(id, { a, b, c: t.p[(k + 2) % 3] }); }
      const list = [];
      for (const x of seen.values()) {
        if (!x) continue;
        const { a, b, c } = x; const len = Math.hypot(b[0] - a[0], b[1] - a[1]); if (len < 0.01) continue;
        let n = [-(b[1] - a[1]) / len, (b[0] - a[0]) / len]; if ((c[0] - a[0]) * n[0] + (c[1] - a[1]) * n[1] > 0) n = [-n[0], -n[1]];
        // Two faces that meet along a part of an edge leave it in the middle of the surface.
        const m = [(a[0] + b[0]) / 2 + n[0] * 0.02, (a[1] + b[1]) / 2 + n[1] * 0.02, (a[2] + b[2]) / 2];
        if (surfaces(m[0], m[1]).some((t) => t.el === e && t.lo < m[2] + 0.05 && t.hi > m[2] - 0.05 && inside(t.p, m[0], m[1]))) continue;
        list.push({ a, b, n, len });
      }
      return list;
    };

    // ---- a floor's edges where one can fall more than FALL metres and nothing stands in the way ----
    const FALL = 0.5; const BESIDE = 0.4;
    const stops = grid((_t, e) => e.kind === 'wall' || e.kind === 'window' || e.kind === 'glass' || e.kind === 'door' || (e.kind === 'rail' && !e.handrail));
    const guarded = (x, y, z) => {
      const tried = new Set();
      for (const dx of [-BESIDE, BESIDE]) for (const dy of [-BESIDE, BESIDE]) for (const t of stops(x + dx, y + dy)) {
        if (tried.has(t) || t.el.lo > z + 0.5 || t.el.hi < z + 0.6) continue;
        tried.add(t);
        if (inside(t.p, x, y) || [0, 1, 2].some((k) => { const q = nearestOn(t.p[k], t.p[(k + 1) % 3], x, y); return Math.hypot(q[0] - x, q[1] - y) <= BESIDE; })) return true;
      }
      return false;
    };
    for (const e of els) {
      if (e.kind !== 'floor' || (e.tag && e.tag !== 'terrace')) continue;
      let open = 0; let fall = 0;
      for (const { a, b, n, len } of edgesOf(e)) {
        const parts = Math.min(400, Math.max(1, Math.ceil(len / 0.25)));
        for (let i = 0; i < parts; i++) {
          const s = (i + 0.5) / parts; const [x, y, z] = [0, 1, 2].map((k) => a[k] + (b[k] - a[k]) * s);
          const h = support(x + n[0] * 0.3, y + n[1] * 0.3, z + 0.3); const low = h === null ? base : h;
          if (low === null || z - low <= FALL) continue;
          const c = above(x - n[0] * 0.1, y - n[1] * 0.1, z + 0.02); if (c !== null && c - z < 1) continue;  // no one walks there
          fall = Math.max(fall, z - low);
          if (!guarded(x, y, z)) open += len / parts;
        }
      }
      if (fall > 0) out.drops.push({ id: e.id, open: open < 0.3 ? 0 : round(open), fall: round(fall) });
    }

    // ---- handrails along the two sides of a ramp ----
    const rails = els.filter((e) => e.kind === 'rail');
    for (const e of els) {
      if (!e.ramp) continue;
      const up = e.tris.filter((t) => t.up > 0.7); let gx = 0; let gy = 0; let flatArea = 0;
      for (const t of up) { const p = t.p; const u = [p[1][0] - p[0][0], p[1][1] - p[0][1], p[1][2] - p[0][2]]; const v = [p[2][0] - p[0][0], p[2][1] - p[0][1], p[2][2] - p[0][2]]; gx += u[1] * v[2] - u[2] * v[1]; gy += u[2] * v[0] - u[0] * v[2]; flatArea += 2 * t.area; }
      const g = Math.hypot(gx, gy); if (!(g > 0.01 * flatArea)) continue;  // a landing
      const to = (p) => [(p[0] * gx + p[1] * gy) / g, (p[1] * gx - p[0] * gy) / g]; const pts = up.flatMap((t) => t.p.map(to));
      const a0 = Math.min(...pts.map((p) => p[0])); const a1 = Math.max(...pts.map((p) => p[0])); const n0 = Math.min(...pts.map((p) => p[1])); const n1 = Math.max(...pts.map((p) => p[1]));
      const along = [[Infinity, -Infinity], [Infinity, -Infinity]];
      for (const r of rails) {
        if (r.hi < e.lo + 0.4 || r.lo > e.hi + 1.5) continue;
        for (const t of r.tris) for (const q of t.p) { const [a, n] = to(q); const k = Math.abs(n - n0) < Math.abs(n - n1) ? 0 : 1; if (a < a0 - 1 || a > a1 + 1 || Math.abs(n - (k ? n1 : n0)) > BESIDE) continue; along[k][0] = Math.min(along[k][0], a); along[k][1] = Math.max(along[k][1], a); }
      }
      out.rampsides.push({ id: e.id, sides: along.filter(([p, q]) => Math.min(q, a1) - Math.max(p, a0) > (a1 - a0) / 2).length });
    }

    // ---- a guard seen from the side, on a raster of half a centimetre ----
    const pick = (list, share) => { if (!list.length) return null; list.sort((a, b) => a - b); return list[Math.min(list.length - 1, Math.floor(list.length * share))]; };
    const BAND = 0.8;
    /** One straight stretch: `s` a point's place along it, `at` the point at a place, `len` its length. An opening is read at most a centimetre too small, never too large. */
    const stretch = (tris, s, at, len) => {
      let z0 = Infinity; let z1 = -Infinity; for (const t of tris) { z0 = Math.min(z0, t.lo); z1 = Math.max(z1, t.hi); }
      const low = z0 - 0.6; let c = Math.max(0.005, len / 6000); while ((len / c) * ((z1 - low) / c) > 6e6) c *= 1.3;
      const W = Math.max(1, Math.ceil(len / c)); const H = Math.ceil((z1 - low) / c) + 1; const full = new Uint8Array(W * H);
      const put = (x, z) => { const i = Math.floor(x / c); const j = Math.floor((z - low) / c); if (i >= 0 && i < W && j >= 0 && j < H) full[j * W + i] = 1; };
      for (const t of tris) {
        const q = t.p.map((p) => [s(p), p[2]]);
        for (let k = 0; k < 3; k++) { const a = q[k]; const b = q[(k + 1) % 3]; const n = Math.ceil(Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])) / (c / 2)) || 1; for (let i = 0; i <= n; i++) put(a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n); }
        if (Math.abs(side(q[0], q[1], q[2][0], q[2][1])) < 1e-9) continue;
        const j1 = Math.min(H - 1, Math.floor((Math.max(q[0][1], q[1][1], q[2][1]) - low) / c)); const i1 = Math.min(W - 1, Math.floor(Math.max(q[0][0], q[1][0], q[2][0]) / c));
        for (let j = Math.max(0, Math.floor((Math.min(q[0][1], q[1][1], q[2][1]) - low) / c)); j <= j1; j++) for (let i = Math.max(0, Math.floor(Math.min(q[0][0], q[1][0], q[2][0]) / c)); i <= i1; i++) if (!full[j * W + i] && inside(q, (i + 0.5) * c, low + (j + 0.5) * c)) full[j * W + i] = 1;
      }
      const top = new Float64Array(W).fill(NaN); for (let i = 0; i < W; i++) for (let j = H - 1; j >= 0; j--) if (full[j * W + i]) { top[i] = low + (j + 1) * c; break; }
      // The floor one stands on along the guard: the higher side; beside a stair the line through the nosings.
      const N = Math.min(400, Math.max(2, Math.ceil(len / 0.1))); const got = []; const falls = [];
      for (let k = 0; k < N; k++) {
        const x = (k + 0.5) * len / N; const z = top[Math.min(W - 1, Math.floor(x / c))]; if (!Number.isFinite(z)) continue;
        const sides = [1, -1].map((d) => { let best = null; for (const r of [0.1, 0.25, 0.4]) { const q = at(x, d * r); const h = support(q[0], q[1], z - 0.3); if (h !== null && (best === null || h > best)) best = h; } return best; });
        const known = sides.filter((h) => h !== null); if (!known.length || z - Math.max(...known) > 2) continue;
        got.push([x, Math.max(...known)]); const other = sides.includes(null) ? base : Math.min(...known); falls.push(other === null ? 0 : Math.max(...known) - other);
      }
      if (got.length < 2) return null;
      const mx = got.reduce((n, p) => n + p[0], 0) / got.length; const mz = got.reduce((n, p) => n + p[1], 0) / got.length;
      const slope = got.reduce((n, p) => n + (p[0] - mx) * (p[1] - mz), 0) / got.reduce((n, p) => n + (p[0] - mx) ** 2, 0); const rest = got.map((p) => p[1] - mz - slope * (p[0] - mx)); const most = Math.max(...rest);
      const line = Math.abs(slope) > 0.05 && most - Math.min(...rest) < 0.45;
      const floor = new Float64Array(W); for (let i = 0, k = 0; i < W; i++) { const x = (i + 0.5) * c; while (k + 1 < got.length && Math.abs(got[k + 1][0] - x) <= Math.abs(got[k][0] - x)) k++; floor[i] = line ? mz + slope * (x - mx) + most : got[k][1]; }
      const heights = []; const gaps = []; const edge = Math.min(0.1, len / 4);
      for (let i = 0; i < W; i++) {
        const x = (i + 0.5) * c; if (x < edge || x > len - edge || !Number.isFinite(top[i])) continue;
        heights.push(top[i] - floor[i]);
        for (let j = Math.max(0, Math.floor((floor[i] - low) / c)); j < H; j++) if (full[j * W + i]) { const d = low + j * c - floor[i]; if (d < 0.5) gaps.push(Math.max(0, d)); break; }
      }
      const gap = gaps.length > 0.03 * W ? pick(gaps, 0.9) : null;
      const reach = Math.min(BAND, (pick(heights, 0.5) || 0) - 2 * c);  // over a guard lower than that there is no opening in it
      // The largest opening in the lowest 0.8 m: at each empty place the lesser of its width and its height.
      const wide = new Uint16Array(W * H); let opening = 0;
      for (let j = 0; j < H; j++) for (let i = 0; i < W;) { if (full[j * W + i]) { i++; continue; } let k = i; while (k < W && !full[j * W + k]) k++; wide.fill(k - i, j * W + i, j * W + k); i = k; }
      for (let i = 0; i < W; i++) {
        const from = Math.max(0, Math.ceil((floor[i] + (gap || 0) - low) / c)); const to = Math.min(H, Math.floor((floor[i] + reach - low) / c));
        for (let j = from; j < to;) { if (full[j * W + i]) { j++; continue; } let k = j; while (k < H && !full[k * W + i]) k++; const tall = k === H ? H * 2 : k - j; for (let m = j; m < Math.min(k, to); m++) opening = Math.max(opening, Math.min(tall, wide[m * W + i])); j = k; }
      }
      return { height: pick(heights, 0.1), gap, opening: opening * c, fall: Math.max(...falls) };
    };
    const whole = new Map(); for (const e of rails) if (!e.handrail) { const w = whole.get(e.id); if (w) { w.tris = w.tris.concat(e.tris); w.lo = Math.min(w.lo, e.lo); w.hi = Math.max(w.hi, e.hi); } else whole.set(e.id, Object.assign({}, e)); }
    for (const e of whole.values()) {
      const f = flat(e); const la = f.a1 - f.a0; const ln = f.n1 - f.n0; const list = []; const NEAR = 0.25;
      const cut = (tris, k, from, len, n) => { if (tris.length && len > 0.3) list.push(stretch(tris, (p) => f.to(p[0], p[1])[k] - from, (x, d) => (k ? f.at(n + d, from + x) : f.at(from + x, n + d)), len)); };
      if (ln <= 0.4) cut(e.tris, 0, f.a0, la, (f.n0 + f.n1) / 2);
      else {
        // A guard round a corner or a balcony: one stretch for each side of its rectangle, and none where it does not follow them.
        const sides = [[0, f.n0], [0, f.n1], [1, f.a0], [1, f.a1]].map(([k, n]) => ({ k, n, tris: e.tris.filter((t) => t.p.every((p) => Math.abs(f.to(p[0], p[1])[1 - k] - n) <= NEAR)) }));
        const on = new Set(sides.flatMap((x) => x.tris)); const all = e.tris.reduce((m, t) => m + t.area, 0); let left = 0; for (const t of e.tris) if (!on.has(t)) left += t.area;
        if (left < 0.1 * all) for (const x of sides) {
          let from = Infinity; let to = -Infinity; for (const t of x.tris) for (const p of t.p) { const a = f.to(p[0], p[1])[x.k]; from = Math.min(from, a); to = Math.max(to, a); }
          if (to - from > 2 * NEAR) cut(x.tris, x.k, from, to - from, x.n);
        }
      }
      const known = list.filter(Boolean); const most = (key) => { const v = known.map((x) => x[key]).filter((x) => x !== null); return v.length ? round(Math.max(...v)) : null; };
      const least = known.map((x) => x.height).filter((x) => x !== null);
      out.guards.push({ id: e.id, height: least.length ? round(Math.min(...least)) : null, opening: most('opening'), gap: most('gap'), fall: most('fall') });
    }

    // ---- what a name points out ----
    const under = (e) => { const cx = (e.box[0] + e.box[2]) / 2; const cy = (e.box[1] + e.box[3]) / 2; for (let r = 0; r <= 1.01; r += 0.25) for (let k = 0; k < 8; k++) { const h = support(cx + r * Math.cos(k * Math.PI / 4), cy + r * Math.sin(k * Math.PI / 4), e.lo + 0.3); if (h !== null) return h; } return null; };
    const apart = (a, b) => Math.hypot(Math.max(0, a[0] - b[2], b[0] - a[2]), Math.max(0, a[1] - b[3], b[1] - a[3]));
    const entries = els.filter((e) => e.kind === 'door' && e.external === true);
    const nearest = (e, list) => { let best = null; for (const x of list) { const d = apart(e.box, x.box); if (!best || d < best.d) best = { d, e: x }; } return best; };
    for (const e of els) {
      if (e.tag === 'charge') { const h = under(e); out.charging.push({ id: e.id, low: h === null ? null : round(Math.max(0, e.lo - h)), top: h === null ? null : round(e.hi - h) }); }
      if (e.tag === 'terrace' || e.tag === 'screen') { const h = under(e); const f = flat(e);
        if (e.tag === 'screen') out.screens.push({ id: e.id, height: h === null ? round(e.hi - e.lo) : round(e.hi - h), length: round(f.a1 - f.a0) });
        else {
          // How far it reaches from the nearest facade: its furthest corner from the walls it lies by.
          const by = els.filter((x) => x.kind === 'wall' && !x.tag && apart(x.box, e.box) < 0.5).map(flat); let reach = null;
          for (const x of [f.a0, f.a1]) for (const y of [f.n0, f.n1]) { const q = f.at(x, y); let d = Infinity; for (const w of by) { const [a, n] = w.to(q[0], q[1]); d = Math.min(d, Math.hypot(Math.max(w.a0 - a, 0, a - w.a1), Math.max(w.n0 - n, 0, n - w.n1))); } if (d < Infinity && (reach === null || d > reach)) reach = d; }
          const low = els.filter((x) => x.kind === 'ground').length ? [f.a0 - 0.3, f.a1 + 0.3].map((a) => f.at(a, (f.n0 + f.n1) / 2)).concat([f.n0 - 0.3, f.n1 + 0.3].map((n) => f.at((f.a0 + f.a1) / 2, n))).map((q) => support(q[0], q[1], e.hi - 0.01)).filter((v) => v !== null) : [];
          const at = low.length ? Math.min(...low) : base; out.terraces.push({ id: e.id, height: at === null || at >= e.hi ? null : round(e.hi - at), reach: round(reach) });
        } }
      if (e.tag === 'walk' || e.tag === 'road' || e.tag === 'rescue') {
        const up = e.tris.filter((t) => t.up > 0.7).sort((a, b) => a.up - b.up); const enough = Math.max(0.25, 0.02 * up.reduce((n, t) => n + t.area, 0));
        // The steepest that covers more than an edge or a kerb.
        let area = 0; let slope = null; for (const t of up) { area += t.area; if (area >= enough) { slope = Math.sqrt(Math.max(0, 1 - t.up * t.up)) / t.up; break; } }
        // The mean width of a strip from its area and its outline, so that a bent walkway is measured too.
        const all = up.reduce((n, t) => n + t.area, 0); const half = edgesOf(e).reduce((n, x) => n + x.len, 0) / 2; const width = half > 0 ? (half - Math.sqrt(Math.max(0, half * half - 4 * all))) / 2 : null;
        const steep = slope === null ? null : Math.round(slope * 1e5) / 1e5; const f = e.tag === 'rescue' ? flat(e) : null;
        if (f) out.ladders.push({ id: e.id, slope: steep, short: round(Math.min(f.a1 - f.a0, f.n1 - f.n0)), long: round(Math.max(f.a1 - f.a0, f.n1 - f.n0)) });
        else (e.tag === 'walk' ? out.walks : out.roads).push({ id: e.id, slope: steep, width: round(width) });
      }
    }
    // ---- the least distance between the outer walls of the model's buildings, from each to the nearest other ----
    const houses = new Map(); for (const e of els) if (e.kind === 'wall' && e.house) { const h = houses.get(e.house); if (h) { h.walls.push(e); h.box = [Math.min(h.box[0], e.box[0]), Math.min(h.box[1], e.box[1]), Math.max(h.box[2], e.box[2]), Math.max(h.box[3], e.box[3])]; } else houses.set(e.house, { id: e.house, box: e.box.slice(), walls: [e] }); }
    if (houses.size > 1) {
      const shape = new Map(); const corners = (e) => { let c = shape.get(e); if (!c) { const f = flat(e); c = [f.at(f.a0, f.n0), f.at(f.a1, f.n0), f.at(f.a1, f.n1), f.at(f.a0, f.n1)]; shape.set(e, c); } return c; };
      const within = (c, p) => { let s = 0; for (let k = 0; k < 4; k++) { const v = side(c[k], c[(k + 1) % 4], p[0], p[1]); if (Math.abs(v) < 1e-9) continue; if (s && Math.sign(v) !== s) return false; s = Math.sign(v); } return true; };
      const between = (a, b) => { let d = Infinity; for (const [p, q] of [[a, b], [b, a]]) for (const x of p) { if (within(q, x)) return 0; for (let k = 0; k < 4; k++) { const n = nearestOn(q[k], q[(k + 1) % 4], x[0], x[1]); d = Math.min(d, Math.hypot(n[0] - x[0], n[1] - x[1])); } } return d; };
      const all = Array.from(houses.values());
      for (const h of all) {
        let best = Infinity; let other = 0;
        for (const x of all.filter((o2) => o2 !== h).map((o2) => ({ o2, d: apart(h.box, o2.box) })).sort((a, b) => a.d - b.d)) {
          if (x.d >= best) break;
          for (const a of h.walls) { if (apart(a.box, x.o2.box) >= best) continue; for (const b of x.o2.walls) { if (apart(a.box, b.box) >= best) continue; const d = between(corners(a), corners(b)); if (d < best) { best = d; other = x.o2.id; } } }
        }
        out.gaps.push({ id: h.id, distance: round(best), other });
      }
    }
    const places = (tag) => els.filter((e) => e.tag === tag);
    if (entries.length) {
      let close = null; for (const e of places('setdown')) { const n = nearest(e, entries); if (n && (!close || n.d < close.d)) close = { d: n.d, id: e.id }; }
      if (close) out.setdowns.push({ id: close.id, distance: round(close.d) });
      const rescue = places('rescue'); if (rescue.length) for (const e of entries) { const n = nearest(e, rescue); if (n) out.rescue.push({ id: e.id, distance: round(n.d) }); }
    }
    return out;
  }

  D.define('analysis/rule-geometry', ['data/datasets', 'data/model', 'analysis/schedule', 'engines/ifc-said', 'platform/worker-parts', 'analysis/stair-headroom', 'data/ifc-places', 'analysis/building-model', 'data/wall-parts'], (datasets, model, schedule, ifc, workerParts, headroom, places, shared, wallParts) => {
    const { ROOMS } = shared;
    const { dataspatiumStairHeadroom } = headroom;
    const OVER = ['IFCBEAM', 'IFCBEAMSTANDARDCASE', 'IFCMEMBER', 'IFCMEMBERSTANDARDCASE', 'IFCDUCTSEGMENT', 'IFCDUCTFITTING', 'IFCPIPESEGMENT', 'IFCCABLECARRIERSEGMENT', 'IFCFLOWSEGMENT', 'IFCLIGHTFIXTURE', 'IFCSIGN'];
    const NAMED = ['IFCSLAB', 'IFCPAVEMENT', 'IFCCOURSE', 'IFCBUILDINGELEMENTPROXY', 'IFCGEOGRAPHICELEMENT', 'IFCOUTLET', 'IFCELECTRICAPPLIANCE', 'IFCFLOWTERMINAL', 'IFCSPACE'];
    /** What each IFC class is to the measures. */
    const KIND = Object.assign({
      IFCSPACE: 'room', IFCDOOR: 'door', IFCDOORSTANDARDCASE: 'door', IFCWINDOW: 'window', IFCWINDOWSTANDARDCASE: 'window', IFCPLATE: 'glass', IFCPLATESTANDARDCASE: 'glass',
      IFCSTAIR: 'stair', IFCSTAIRFLIGHT: 'stair', IFCRAMP: 'stair', IFCRAMPFLIGHT: 'stair', IFCSLAB: 'floor', IFCSLABSTANDARDCASE: 'floor', IFCSLABELEMENTEDCASE: 'floor',
      IFCPAVEMENT: 'ground', IFCCOURSE: 'ground', IFCSITE: 'ground', IFCGEOGRAPHICELEMENT: 'ground', IFCWALL: 'wall', IFCWALLSTANDARDCASE: 'wall', IFCWALLELEMENTEDCASE: 'wall',
      IFCRAILING: 'rail', IFCROOF: 'roof', IFCCOVERING: 'cover', IFCOUTLET: 'other', IFCELECTRICAPPLIANCE: 'other', IFCFLOWTERMINAL: 'other', IFCBUILDINGELEMENTPROXY: 'other',
      // What only the free height over a stair asks for (P-1001).
      IFCCOLUMN: 'part', IFCCOLUMNSTANDARDCASE: 'part', IFCFOOTING: 'part',
    }, Object.fromEntries(OVER.map((c) => [c, 'over'])));
    /** The words in a name or an ObjectType that say what IFC has no class of its own for. */
    const NAMES = [
      ['charge', /ladd(nings)?(punkt|stolpe|station|box|uttag)|elbilsladd|charging (point|station|post)|ev charger|wallbox|lade(punkt|säule|station|box)/i],
      ['rescue', /räddningsfordon|räddningsuppställning|brandbil|brandredningsareal|redningsareal|oppstillingsplass|pelastuspaikka|nostopaikka|feuerwehr(aufstell|bewegungs|fahrzeug)|(aufstell|bewegungs)?flächen? für die feuerwehr|fire (engine|truck|appliance|vehicle)/i],
      ['road', /räddningsväg|brandväg|brandvej|tilkørselsvej|atkomstvei|pelastustie|feuerwehr(zufahrt|umfahrt|durchfahrt)|(zu|um|durch)fahrt für die feuerwehr|fire (access )?(road|lane)/i],
      ['setdown', /angöring|set-?down|drop-?off|(hol|bring)zone/i],
      ['walk', /gångväg|gångbana|gångstig|entrégång|footpath|footway|walkway|sidewalk|gehweg|gehsteig|bürgersteig|fu(ß|ss)weg/i],
      ['terrace', /altan|terrass|veranda|freisitz|(^|[^a-z])(terrace|platting)/i],
      ['screen', /levegg|insynsskydd|vindskydd|skjermvegg|sichtschutz|windschutz|(privacy|wind) ?screen/i],
    ];
    /** The names of rooms one passes through. */
    const PASSAGE = /korridor|passage|trapphus|trapphall|entré|farstu|\bhall(en)?\b|kommunikation|loftgång|corridor|hallway|stairwell|staircase|lobby|\bentrance\b|trapperom|trapperum|käytävä|porrashuone|flur\b|treppen(haus|raum)|\bdiele\b|laubengang|windfang|\beingang(s(bereich|halle|flur))?\b/i;
    const tagOf = (text) => { const hit = NAMES.find(([, re]) => /** @type {RegExp} */ (re).test(text)); return hit ? String(hit[0]) : ''; };
    const yes = (v) => /^(true|t|1|sant|ja|\.t\.)$/i.test(String(v));
    const refOf = (v) => (v && v.r !== undefined ? Number(v.r) : null);

    async function facts(id) {
      const { engine, meta } = await datasets.ensureOpen(id);
      const all = async (sql) => { const r = await engine.exec(sql); return r[0] ? r[0].values : []; };
      const list = (names) => names.map((n) => `'${n}'`).join(', ');
      const label = new Map((await all('select id, guid, typ, namn from data')).map((r) => [Number(r[0]), { guid: String(r[1] || ''), label: `#${r[0]} ${r[2] || ''} ${r[3] ? `'${r[3]}'` : '-'}` }]));
      const roofs = new Set(); const roofWholes = new Set(); const railOf = new Map(); const railings = new Set(); const lifts = new Set(); const handrails = new Set(); const passage = new Set();
      const tags = new Map(); const panes = new Set(); const parts = new Set(); const curtains = new Set(); const holders = new Set(); const stairs = new Set(); const stairOf = new Map(); const aggregates = [];
      const use = new Map(); const zones = new Set(); const groups = []; const contained = []; const houses = new Set(); const levels = []; const named = new Map(); const factor = schedule.LABELS[String((((meta || {}).model || {}).units || {}).LENGTHUNIT || 'm')] || 1;
      for (const r of await all(`select id, upper(typ), attribut from _entities where upper(typ) in (${list([...NAMED, 'IFCCURTAINWALL', 'IFCRAILING', 'IFCSTAIR', 'IFCSTAIRFLIGHT', 'IFCRAMP', 'IFCBUILDING', 'IFCBUILDINGSTOREY', 'IFCZONE', 'IFCRELASSIGNSTOGROUP', 'IFCRELCONTAINEDINSPATIALSTRUCTURE', 'IFCWALL', 'IFCWALLSTANDARDCASE', 'IFCWALLELEMENTEDCASE', 'IFCWINDOW', 'IFCDOOR', 'IFCROOF', 'IFCRELAGGREGATES', 'IFCTRANSPORTELEMENT'])})`)) {
        const eid = Number(r[0]); const typ = String(r[1]);
        if (typ === 'IFCROOF') { roofWholes.add(eid); continue; }
        if (typ === 'IFCTRANSPORTELEMENT') { if (places.predefinedOf(typ, schedule.argsOf(String(r[2] || ''))) === 'ELEVATOR') lifts.add(eid); continue; }
        if (typ === 'IFCSTAIR' || typ === 'IFCRAMP') stairs.add(eid); if (typ === 'IFCRAMP') continue;
        if (typ === 'IFCRAILING') { railings.add(eid); if (places.predefinedOf(typ, schedule.argsOf(String(r[2] || ''))) === 'HANDRAIL') handrails.add(eid); }
        if (typ === 'IFCWINDOW' || typ === 'IFCDOOR' || typ === 'IFCRAILING' || typ === 'IFCSTAIR' || typ === 'IFCSTAIRFLIGHT') { holders.add(eid); continue; }
        if (typ === 'IFCCURTAINWALL') { curtains.add(eid); holders.add(eid); continue; }
        const a = schedule.argsOf(String(r[2] || ''));
        if (typ === 'IFCRELAGGREGATES') { aggregates.push([refOf(a[4]), (Array.isArray(a[5]) ? a[5] : []).map(refOf)]); continue; }
        if (typ === 'IFCRELASSIGNSTOGROUP') { groups.push([refOf(a[6]), (Array.isArray(a[4]) ? a[4] : []).map(refOf)]); continue; }
        if (typ === 'IFCRELCONTAINEDINSPATIALSTRUCTURE') { contained.push([refOf(a[5]), (Array.isArray(a[4]) ? a[4] : []).map(refOf)]); continue; }
        const own = [a[2], a[4], a[7]].filter((x) => typeof x === 'string').join(' ');
        if (typ === 'IFCBUILDING' || typ === 'IFCBUILDINGSTOREY' || typ === 'IFCZONE') {
          named.set(eid, { guid: String(a[0] || ''), label: `#${eid} ${{ IFCBUILDING: 'IfcBuilding', IFCZONE: 'IfcZone', IFCBUILDINGSTOREY: 'IfcBuildingStorey' }[typ]} ${typeof a[2] === 'string' && a[2] ? `'${a[2]}'` : '-'}` });
          if (typ === 'IFCBUILDING') houses.add(eid); else if (typ === 'IFCBUILDINGSTOREY') { if (typeof a[9] === 'number') levels.push([eid, a[9] * factor]); } else if (ROOMS.UNIT.test([a[2], a[4], a[5]].filter((x) => typeof x === 'string').join(' '))) zones.add(eid);
          continue;
        }
        if (/^IFCWALL/.test(typ)) { if (tagOf(own) === 'screen') tags.set(eid, 'screen'); continue; }
        if (typ === 'IFCSPACE') use.set(eid, { stay: ROOMS.STAY.test(own), living: ROOMS.LIVING.test(own), store: ROOMS.STORE.test(own), work: ROOMS.WORK.test(own) });
        if (typ === 'IFCSPACE' && PASSAGE.test(own)) passage.add(eid);
        if (typ === 'IFCSLAB' && places.predefinedOf(typ, a) === 'ROOF') roofs.add(eid);
        const tag = places.predefinedOf(typ, a) === 'SIDEWALK' ? 'walk' : tagOf(own);
        if (tag && !(typ === 'IFCSPACE' && (tag === 'terrace' || tag === 'screen'))) tags.set(eid, tag);
      }
      // A pane is a plate in a curtain wall; the bars of a curtain wall, a railing or a window are not parts that hang.
      for (const [whole, list2] of aggregates) for (const x of list2) { if (curtains.has(whole)) panes.add(x); if (holders.has(whole)) parts.add(x); if (stairs.has(whole)) stairOf.set(x, whole); if (railings.has(whole)) railOf.set(x, whole); if (roofWholes.has(whole)) roofs.add(x); }
      const homeOf = new Map(); for (const [zone, list2] of groups) if (zones.has(zone)) for (const x of list2) if (!homeOf.has(x)) homeOf.set(x, zone);
      // The building an element stands in: up through its whole and its storey.
      const up = new Map(); for (const [whole, list2] of aggregates.concat(contained)) for (const x of list2) up.set(x, whole);
      const houseOf = (x) => { for (let i = 0; x && i < 20; i++) { if (houses.has(x)) return x; x = up.get(x) || 0; } return 0; };
      // Floor to floor in the buildings of three storeys and more.
      const heights = []; for (const house of houses) { const own2 = levels.filter(([x]) => houseOf(x) === house).sort((p, q) => p[1] - q[1]); if (own2.length > 2) for (let i = 0; i + 1 < own2.length; i++) heights.push({ id: own2[i][0], height: Math.round((own2[i + 1][1] - own2[i][1]) * 1000) / 1000 }); }
      const has = (name) => new Map(name.map((r) => [Number(r[0]), yes(r[1])]));
      const props = (name, sets) => all(`select id, varde, coalesce(kalla, '') = 'typ' from _properties where namn in (${list(name)}) and uppsattning in (${list(sets)}) order by 3 desc`);
      const exit = has(await props(['FireExit'], ['Pset_WindowCommon', 'Pset_DoorCommon'])); const external = has(await props(['IsExternal'], ['Pset_DoorCommon']));
      const safe = new Set((await props(['IsTempered', 'IsLaminated'], ['Pset_DoorWindowGlazingType'])).filter((r) => yes(r[1])).map((r) => Number(r[0])));
      return { label, tags, panes, parts, exit, external, safe, roofs, railOf, handrails, passage, stairOf, use, homeOf, houseOf, heights, named, lifted: Array.from(new Set(Array.from(lifts, houseOf))).filter(Boolean) };
    }
    /** Runs in the worker: the measures, and the least free height over each stair and ramp that something hangs over; `above`: the bodies that only it asks for. */
    function dataspatiumRuleMeasures(input) { const r = dataspatiumRuleGeometry(input); r.stairclears = dataspatiumStairHeadroom({ items: input.items.concat(input.above || []) }).filter((x) => x.clear !== null).map((x) => ({ id: x.id, clear: x.clear })); return r; }
    /** The core in a worker of its own, which ends with the answer. @param {any} input @param {ArrayBuffer[]} transfer @returns {Promise<any>} */
    const compute = (input, transfer) => workerParts.compute('rule-geometry', dataspatiumRuleGeometry.toString() + '\n' + headroom.source + '\n' + dataspatiumRuleMeasures.toString(), 'dataspatiumRuleMeasures', input, transfer);
    /**
     * The geometry's part of the rule library's measures, each element with its GlobalId and label as the wheel gives them.
     * @param {string} datasetId a model dataset with its file @returns {Promise<Record<string, any[]>>}
     */
    async function measure(datasetId) {
      const ds = await datasets.get(datasetId);
      const original = ds ? await model.original(datasetId) : null;
      if (!original) throw new Error(D.t('clash.err.nofile', { name: ds ? ds.name : datasetId }));
      const f = await facts(datasetId);
      const bytes = original.bytes instanceof Uint8Array ? original.bytes : new Uint8Array(original.bytes);
      const items = []; const above = []; const transfer = []; let rooms = false;
      for (const b of await wallParts.bodies(ifc, bytes, Object.keys(KIND))) {
        const guard = f.railOf.get(b.id) || (KIND[b.type] === 'rail' ? b.id : 0); const id = guard || b.id;
        const kind = guard ? 'rail' : KIND[b.type] === 'floor' && f.roofs.has(b.id) ? 'roof' : KIND[b.type]; const tag = f.tags.get(b.id) || '';
        if (!kind || kind === 'part' || (kind === 'glass' && !f.panes.has(b.id)) || (kind === 'over' && f.parts.has(b.id)) || (kind === 'other' && !tag)) {
          // A bar of a window, a door or a curtain wall is not what one walks under; a part of a stair may be its next step.
          if (kind && (!f.parts.has(b.id) || f.stairOf.has(b.id))) { above.push({ id, kind: 'part', whole: f.stairOf.get(b.id) || 0, pos: b.pos, ix: b.ix }); transfer.push(b.pos.buffer, b.ix.buffer); }
          continue;
        }
        if (kind === 'room' && !tag) rooms = true;
        items.push({ id, kind, tag, whole: f.stairOf.get(b.id) || 0, exit: f.exit.get(b.id) === true, external: f.external.has(b.id) ? f.external.get(b.id) : null, safe: f.safe.has(b.id), passage: f.passage.has(b.id), ramp: /^IFCRAMP/.test(b.type), handrail: guard ? f.handrails.has(guard) : false, ...(f.use.get(b.id) || {}), home: f.homeOf.get(b.id) || 0, house: (kind === 'wall' && !tag) || kind === 'door' || kind === 'room' ? f.houseOf(b.id) : 0, pos: b.pos, ix: b.ix });
        transfer.push(b.pos.buffer, b.ix.buffer);
      }
      const got = await compute({ items, above, rooms, lifted: f.lifted }, transfer);
      got.storeyheights = f.heights;
      for (const list of Object.values(got)) for (const x of /** @type {any[]} */ (list)) Object.assign(x, f.named.get(x.id) || f.label.get(x.id) || { guid: '', label: '#' + x.id });
      return got;
    }
    return { KIND, NAMES, PASSAGE, tagOf, measure, dataspatiumRuleGeometry, dataspatiumRuleMeasures };
  });
})();
