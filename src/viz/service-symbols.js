// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The symbols of installations on a drawing (P-1616), drawn for the app from shapes that are common property in the trade: a valve's two
 * triangles, a pump's ring with the triangle the flow's way, a fan's two lines that draw together, a damper's blade across the duct, a
 * terminal's square with one diagonal or two. No standard's or other program's symbol file is copied. Each is in a square of one,
 * its middle at 0,0 and the flow along +x, as open lines and as areas filled with the line's ink. Pure.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/service-symbols', ['data/devices'], (devices) => {
    const ring = (r, x = 0, y = 0, n = 24) => Array.from({ length: n + 1 }, (_v, i) => [x + r * Math.cos((i * 2 * Math.PI) / n), y + r * Math.sin((i * 2 * Math.PI) / n)]);
    const box = (w, h) => [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2], [-w / 2, -h / 2]];
    const LEFT = [[-0.5, -0.3], [0, 0], [-0.5, 0.3], [-0.5, -0.3]]; const RIGHT = [[0.5, -0.3], [0, 0], [0.5, 0.3], [0.5, -0.3]];
    /** The shapes. `cover`: what is white under it, so that the line it stands on does not run through. @type {Record<string, {lines: number[][][], fill?: number[][][], cover?: number[][]}>} */
    const SHAPES = {
      valve: { lines: [LEFT, RIGHT], cover: box(1, 0.6) },
      check: { lines: [LEFT, RIGHT], fill: [LEFT], cover: box(1, 0.6) },
      control: { lines: [LEFT, RIGHT, [[0, 0], [0, 0.4]], ring(0.13, 0, 0.53, 12)], cover: box(1, 0.6) },
      safety: { lines: [LEFT, RIGHT, [[0, 0], [0, 0.6]], [[-0.15, 0.2], [0.15, 0.3]], [[-0.15, 0.35], [0.15, 0.45]]], cover: box(1, 0.6) },
      tap: { lines: [[[-0.5, 0], [0.2, 0], [0.2, -0.35]], [[-0.1, 0.3], [0.3, 0.3]], [[0.1, 0], [0.1, 0.3]]] },
      damper: { lines: [[[-0.25, -0.5], [0.25, 0.5]], ring(0.08, 0, 0, 12)] },
      firedamper: { lines: [box(0.45, 1), [[-0.225, -0.5], [0.225, 0.5]]], fill: [[[-0.225, -0.5], [0.225, 0.5], [-0.225, 0.5], [-0.225, -0.5]]], cover: box(0.45, 1) },
      pump: { lines: [ring(0.5), [[-0.25, -0.43], [0.5, 0], [-0.25, 0.43]]], cover: ring(0.5) },
      fan: { lines: [ring(0.5), [[-0.35, -0.36], [0.47, -0.17]], [[-0.35, 0.36], [0.47, 0.17]]], cover: ring(0.5) },
      meter: { lines: [ring(0.5), [[-0.5, 0], [0.5, 0]], [[0, 0], [0.25, 0.43]]], cover: ring(0.5) },
      filter: { lines: [box(0.7, 1), [[-0.35, -0.5], [0, -0.25], [-0.35, 0], [0, 0.25], [-0.35, 0.5]]], cover: box(0.7, 1) },
      silencer: { lines: [box(1, 0.8), [[-0.35, 0.15], [0.35, 0.15]], [[-0.35, -0.15], [0.35, -0.15]]], cover: box(1, 0.8) },
      supply: { lines: [box(1, 1), [[-0.5, -0.5], [0.5, 0.5]], [[-0.5, 0.5], [0.5, -0.5]]], cover: box(1, 1) },
      extract: { lines: [box(1, 1), [[-0.5, -0.5], [0.5, 0.5]]], cover: box(1, 1) },
      terminal: { lines: [box(1, 1), ring(0.2, 0, 0, 12)], cover: box(1, 1) },
      up: { lines: [ring(0.5)], fill: [[[0, 0.34], [-0.3, -0.18], [0.3, -0.18], [0, 0.34]]], cover: ring(0.5) },
      down: { lines: [ring(0.5)], fill: [[[0, -0.34], [-0.3, 0.18], [0.3, 0.18], [0, -0.34]]], cover: ring(0.5) },
      through: { lines: [ring(0.5)], fill: [[[0, 0.42], [-0.22, 0.06], [0.22, 0.06], [0, 0.42]], [[0, -0.42], [-0.22, -0.06], [0.22, -0.06], [0, -0.42]]], cover: ring(0.5) },
      drop: { lines: [ring(0.5)], cover: ring(0.5) },
      board: { lines: [box(1, 0.6)], fill: [[[-0.5, -0.3], [0.5, -0.3], [0.5, 0.3], [-0.5, -0.3]]], cover: box(1, 0.6) },
      junction: { lines: [ring(0.3)], fill: [ring(0.1)], cover: ring(0.3) },
      unit: { lines: [box(1, 0.8)], cover: box(1, 0.8) },
    };
    // The outlets', switches' and luminaires' signs as the plans have them (P-984), for a diagram.
    for (const [name, lines] of Object.entries(devices.SYMBOLS)) SHAPES[name] = { lines: lines.map((l) => l.map(([x, y]) => [x, y - 0.5])), cover: ring(0.5) };
    const NAMES = Object.keys(SHAPES);
    /** How far apart an area's lines are (mm on the paper). */
    const GAP = 0.25;
    /** What a symbol is called: its key among the texts. @param {string} name */
    const wordOf = (name) => (devices.SYMBOLS[name] ? 'devices.symbol.' : 'drawing.services.symbol.') + name;
    /** Those that stay upright on the sheet whichever way their pipe runs. */
    const UPRIGHT = new Set(['supply', 'extract', 'terminal', 'up', 'down', 'through', 'drop', 'unit', 'board', 'junction', ...Object.keys(devices.SYMBOLS)]);
    /** Those as wide as their duct. */
    const ACROSS = new Set(['damper', 'firedamper', 'silencer', 'filter']);

    /** Which symbol a part has; '' for one whose own form is what the drawing shows. @param {string} cls @param {string} [form] its PredefinedType @param {string} [flow] SINK for air into the terminal (supply air) */
    function symbolOf(cls, form = '', flow = '') {
      switch (cls.toUpperCase().replace(/^IFC/, '')) {
        case 'VALVE': return /CHECK|ANTIVACUUM/.test(form) ? 'check' : /REGULAT|COMMISSION|CHANGEOVER|DIVERT|MIXING|FLUSH/.test(form) ? 'control' : /SAFETY|PRESSURERE/.test(form) ? 'safety' : /FAUCET|DRAWOFF/.test(form) ? 'tap' : 'valve';
        case 'DAMPER': return /FIRE|SMOKE/.test(form) ? 'firedamper' : 'damper';
        case 'PUMP': return 'pump'; case 'FAN': return 'fan'; case 'FLOWMETER': return 'meter'; case 'FILTER': return 'filter'; case 'DUCTSILENCER': return 'silencer';
        case 'AIRTERMINAL': return flow === 'SINK' ? 'supply' : flow === 'SOURCE' ? 'extract' : 'terminal';
        case 'ELECTRICDISTRIBUTIONBOARD': case 'DISTRIBUTIONBOARD': case 'ELECTRICDISTRIBUTIONPOINT': return 'board'; case 'JUNCTIONBOX': return 'junction';
        default: return '';
      }
    }
    /** Where a point of a symbol's square lands on the paper (mm, y down). @param {string} name @param {number[]} c @param {number} size @param {number} angle */
    const placed = (name, c, size, angle) => { const turn = UPRIGHT.has(name) ? 0 : angle; const cos = Math.cos(turn) * size; const sin = Math.sin(turn) * size; return (/** @type {number[]} */ p) => [c[0] + p[0] * cos + p[1] * sin, c[1] + p[0] * sin - p[1] * cos]; };
    /** An area (convex, closed) as one line to and fro across it, `gap` mm apart, for what has lines only. @param {number[][]} ring @param {number} gap @returns {number[][]} */
    function hatched(ring, gap) {
      const ys = ring.map((p) => p[1]); const y0 = Math.min(...ys); const y1 = Math.max(...ys); const n = Math.max(1, Math.min(40, Math.round((y1 - y0) / gap))); const out = [];
      for (let i = 0; i < n; i++) {
        const y = y0 + ((i + 0.5) * (y1 - y0)) / n; const xs = [];
        for (let j = 1; j < ring.length; j++) { const [a, b] = [ring[j - 1], ring[j]]; if ((a[1] > y) !== (b[1] > y)) xs.push(a[0] + ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1])); }
        if (xs.length < 2) continue; const ends = [[Math.min(...xs), y], [Math.max(...xs), y]]; out.push(...(i % 2 ? ends.reverse() : ends));
      }
      return out;
    }
    /** A symbol as lines alone, its areas hatched (P-1683). @param {string} name @param {number[]} c @param {number} size @param {number} angle draw's @returns {number[][][]} */
    function linesOf(name, c, size, angle) {
      const shape = SHAPES[name]; if (!shape) return []; const at = placed(name, c, size, angle);
      return shape.lines.map((l) => l.map(at)).concat((shape.fill || []).map((f) => hatched(f.map(at), GAP)));
    }
    /**
     * A symbol on the paper. @param {any} ctx @param {string} name @param {number[]} c its middle (mm, y down) @param {number} size mm @param {number} angle the flow's way on the paper, radians, clockwise
     * @param {{color: string, width?: number, cover?: string|null}} look
     */
    function draw(ctx, name, c, size, angle, look) {
      const shape = SHAPES[name]; if (!shape) return;
      const at = placed(name, c, size, angle);
      const path = (pts) => { ctx.beginPath(); pts.forEach((p, i) => { const q = at(p); if (i) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]); }); };
      ctx.setLineDash([]); ctx.lineWidth = look.width || 0.25; ctx.strokeStyle = look.color;
      if (shape.cover && look.cover !== null) { path(shape.cover); ctx.closePath(); ctx.fillStyle = look.cover || '#ffffff'; ctx.fill(); }
      ctx.fillStyle = look.color; for (const f of shape.fill || []) { path(f.slice(0, -1)); ctx.closePath(); ctx.fill(); }
      for (const l of shape.lines) { path(l); ctx.stroke(); }
    }
    return { NAMES, SHAPES, UPRIGHT, ACROSS, wordOf, symbolOf, hatched, linesOf, draw, GAP };
  });
})();
