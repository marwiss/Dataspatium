// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Outlets, switches, luminaires and smoke detectors (P-984) as Bygg's Eluttag och armaturer places them and the plan and the drawings
 * show them: what each is in IFC, where one lies against the nearest side of a wall, the steps that make it, and its symbol. The
 * symbols are simple figures of the app's own, drawn as lines in a unit square with the wall along x at y = 0 and the room above it;
 * they are no standard's. The sizes and heights are common ones to begin with, for the one who places to change. A symbol stands at
 * the wall beside the element, whichever program made it and however its own frame is turned; away from a wall it is drawn round the
 * element. Pure; metres in the storey's plane.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/devices', [], () => {
    const RAD = Math.PI / 180;
    /**
     * What can be placed: the class and its kind, on a wall or in a ceiling, its size (width along the wall, depth out from it, height;
     * a round one its width across) and the height of its middle over the floor.
     * @type {Record<string, {cls: string, type: string, on: 'wall'|'ceiling', width: number, depth: number, height: number, at?: number, round?: boolean, symbol: string}>}
     */
    const KINDS = {
      outlet: { cls: 'IfcOutlet', type: 'POWEROUTLET', on: 'wall', width: 0.085, depth: 0.02, height: 0.085, at: 0.3, symbol: 'outlet' },
      data: { cls: 'IfcOutlet', type: 'DATAOUTLET', on: 'wall', width: 0.085, depth: 0.02, height: 0.085, at: 0.3, symbol: 'data' },
      switch: { cls: 'IfcSwitchingDevice', type: 'TOGGLESWITCH', on: 'wall', width: 0.085, depth: 0.02, height: 0.085, at: 1, symbol: 'switch' },
      walllight: { cls: 'IfcLightFixture', type: 'POINTSOURCE', on: 'wall', width: 0.2, depth: 0.1, height: 0.2, at: 2, symbol: 'light' },
      ceilinglight: { cls: 'IfcLightFixture', type: 'POINTSOURCE', on: 'ceiling', width: 0.3, depth: 0.3, height: 0.08, round: true, symbol: 'light' },
      smoke: { cls: 'IfcSensor', type: 'SMOKESENSOR', on: 'ceiling', width: 0.1, depth: 0.1, height: 0.04, round: true, symbol: 'smoke' },
    };
    /** How near (m) a wall's side a click is taken to it, and how near it an element of the file stands to be on it. */
    const REACH = 1; const ON = 0.15;
    const tidy = (/** @type {number} */ v) => Math.round(v * 1e6) / 1e6 + 0;

    /** The points of an arc round c. @param {number[]} c @param {number} r @param {number} [from] degrees @param {number} [to] */
    const arc = (c, r, from = 0, to = 360) => { const n = Math.ceil(Math.abs(to - from) / 15); return Array.from({ length: n + 1 }, (_x, i) => { const a = (from + ((to - from) * i) / n) * RAD; return [tidy(c[0] + r * Math.cos(a)), tidy(c[1] + r * Math.sin(a))]; }); };
    const D45 = 0.5 * Math.SQRT1_2;
    /** The symbols by name: lines in a unit square; `on` against a wall, `free` round the middle. */
    const SYMBOLS = {
      outlet: [[[0, 0], [0, 0.35]], arc([0, 0.85], 0.5, 180, 360)],
      data: [[[0, 0], [0, 0.35], [-0.45, 0.95], [0.45, 0.95], [0, 0.35]]],
      switch: [arc([0, 0.2], 0.2), [[0.13, 0.35], [0.6, 0.95], [0.78, 0.81]]],
      light: [arc([0, 0.5], 0.5), [[-D45, 0.5 - D45], [D45, 0.5 + D45]], [[-D45, 0.5 + D45], [D45, 0.5 - D45]]],
      smoke: [arc([0, 0.5], 0.5), arc([0, 0.5], 0.28), arc([0, 0.5], 0.06)],
    };
    const OF_OUTLET = /^(DATA|COMMUNICATIONS|TELEPHONE|AUDIOVISUAL)OUTLET$/;
    const HAND = ['TOGGLESWITCH', 'MOMENTARYSWITCH', 'DIMMERSWITCH', 'SELECTORSWITCH', 'KEYPAD'];
    /** The symbol of an element by its class and kind; '' for one that has none (a contactor, a temperature sensor). @param {any} type @param {any} [predefined] */
    function symbolOf(type, predefined) {
      const cls = String(type || '').toLowerCase(); const kind = String(predefined || '').toUpperCase(); const open = !kind || kind === 'NOTDEFINED';
      if (cls === 'ifcoutlet') return OF_OUTLET.test(kind) ? 'data' : 'outlet';
      if (cls === 'ifcswitchingdevice') return open || HAND.includes(kind) ? 'switch' : '';
      if (cls === 'ifclightfixture') return 'light';
      return cls === 'ifcsensor' && kind === 'SMOKESENSOR' ? 'smoke' : '';
    }
    /**
     * A symbol's lines. @param {string} name @param {number[]} at its place: the foot on the wall, or the middle @param {number[]|null} out the
     * way out of the wall, null for one that stands free @param {number} size how large it is drawn @returns {number[][][]}
     */
    function linesOf(name, at, out, size) {
      const list = /** @type {Record<string, number[][][]>} */ (SYMBOLS)[name] || []; const n = out || [0, 1]; const down = out ? 0 : 0.5;
      return list.map((line) => line.map(([x, y]) => [at[0] + (n[1] * x + n[0] * (y - down)) * size, at[1] + (-n[0] * x + n[1] * (y - down)) * size]));
    }

    /** Whether a point lies in a ring. @param {number[]} p @param {number[][]} ring */
    function inside(p, ring) {
      let is = false;
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [a, b] = [ring[i], ring[j]];
        if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) is = !is;
      }
      return is;
    }
    /**
     * The nearest side of a wall that a point can be put on, within `reach` metres; a stretch that another wall covers, and an end or a
     * side shorter than the element, are passed over. @param {Array<{id: any, name?: string, ring: number[][]}>} walls @param {number[]} q @param {{width?: number, reach?: number, only?: any}} [options]
     *   only: the one wall to look at
     * @returns {{wall: any, foot: number[], out: number[], away: number}|null} foot on the side, out the way out of the wall
     */
    function sideAt(walls, q, options = {}) {
      const half = (options.width || 0) / 2; let best = null; let least = options.reach === undefined ? REACH : options.reach;
      for (const w of walls) {
        if (options.only !== undefined && options.only !== null && String(w.id) !== String(options.only)) continue;
        const sum = w.ring.reduce((/** @type {number} */ area, a, i) => { const b = w.ring[(i + 1) % w.ring.length]; return area + a[0] * b[1] - b[0] * a[1]; }, 0); const turn = sum > 0 ? 1 : -1;
        for (let i = 0; i < w.ring.length; i++) {
          const a = w.ring[i]; const b = w.ring[(i + 1) % w.ring.length]; const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
          if (l < Math.max(1e-6, 2 * half - 1e-9)) continue;
          const u = [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; const out = [turn * u[1], -turn * u[0]];
          const k = Math.min(l - half, Math.max(half, (q[0] - a[0]) * u[0] + (q[1] - a[1]) * u[1])); const foot = [a[0] + u[0] * k, a[1] + u[1] * k]; const away = Math.hypot(q[0] - foot[0], q[1] - foot[1]);
          if (away >= least) continue;
          const before = [foot[0] + out[0] * 0.005, foot[1] + out[1] * 0.005];
          if (walls.some((x) => x !== w && inside(before, x.ring))) continue;
          least = away; best = { wall: w, foot: foot.map(tidy), out: out.map(tidy), away };
        }
      }
      return best;
    }
    /** The walls of a storey's plan (data/ifc-step) as sideAt takes them. @param {any} plan */
    const wallsOf = (plan) => ((plan && plan.outlines) || []).filter((/** @type {any} */ x) => /^IfcWall/.test(x.type)).flatMap((/** @type {any} */ x) => (x.rings || []).filter((/** @type {any} */ r) => r && r.length >= 3).map((/** @type {any} */ ring) => ({ id: x.id, name: x.name || '', ring })));

    /**
     * The symbols of a storey's plan: of its `devices` (data/ifc-step), each against the wall it stands at, else where it is.
     * @param {any} plan @returns {Array<{id: any, guid: string, symbol: string, at: number[], out: number[]|null}>}
     */
    function marksOf(plan) {
      const list = (plan && plan.devices) || []; if (!list.length) return [];
      const walls = wallsOf(plan); const rings = new Map(((plan && plan.outlines) || []).map((/** @type {any} */ x) => [x.id, (x.rings || [])[0]]));
      return list.flatMap((/** @type {any} */ x) => {
        const symbol = symbolOf(x.type, x.predefined); if (!symbol) return [];
        const ring = rings.get(x.id); const at = ring && ring.length ? [0, 1].map((k) => (Math.min(...ring.map((/** @type {number[]} */ p) => p[k])) + Math.max(...ring.map((/** @type {number[]} */ p) => p[k]))) / 2) : x.origin;
        const side = symbol === 'smoke' ? null : sideAt(walls, at, { reach: ON });
        return [{ id: x.id, guid: x.guid || '', symbol, at: side ? side.foot : at.map(tidy), out: side ? side.out : null }];
      });
    }
    /** The symbol of a create_element step in the change set, or null. @param {any} op @returns {{symbol: string, line: number[][]}|null} line: the place, and for one on a wall a metre out from it */
    function markOf(op) {
      const symbol = op && op.tool === 'create_element' && Array.isArray(op.at) ? symbolOf(op.ifc_class, op.predefined_type) : '';
      if (!symbol) return null;
      const a = ((Number(op.rotation) || 0) + 90) * RAD; const out = [Math.cos(a), Math.sin(a)]; const s = op.shape;
      if (symbol === 'smoke' || !s || s.profile !== 'rectangle') return { symbol, line: [op.at.slice(0, 2)] };
      const foot = [tidy(op.at[0] - out[0] * s.y / 2), tidy(op.at[1] - out[1] * s.y / 2)];
      return { symbol, line: [foot, [tidy(foot[0] + out[0]), tidy(foot[1] + out[1])]] };
    }

    /**
     * The element's step. @param {string} kind @param {{width: number, depth: number, height: number}} size @param {{storey: string|null, name: string, at: number[], z: number, out?: number[]|null}} place at: the foot
     *   on the wall, or the middle; z: the height of its middle over the storey, or of the ceiling it hangs under
     */
    function stepOf(kind, size, place) {
      const k = KINDS[kind]; const n = place.out || null; const width = size.width; const depth = k.round ? width : size.depth;
      const at = n ? [tidy(place.at[0] + n[0] * depth / 2), tidy(place.at[1] + n[1] * depth / 2)] : place.at.map(tidy);
      return { tool: 'create_element', args: { storey: place.storey, ifc_class: k.cls, predefined_type: k.type, object_type: null, type: null, name: place.name, at, z: tidy(k.on === 'wall' ? place.z - size.height / 2 : place.z - size.height),
        rotation: n ? tidy((Math.atan2(n[1], n[0]) / RAD - 90 + 360) % 360) : 0,
        shape: k.round ? { profile: 'circle', x: null, y: null, radius: tidy(width / 2), outline: null, depth: size.height, along: 'z' } : { profile: 'rectangle', x: width, y: depth, radius: null, outline: null, depth: size.height, along: 'z' },
        stair: null, part_of: null, host: null } };
    }
    return { KINDS, SYMBOLS, REACH, symbolOf, linesOf, inside, sideAt, wallsOf, marksOf, markOf, stepOf };
  });
})();
