// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The symbols and the lines across that are painted on a road (P-2173), drawn by the app from measures in the road authority's figures
 * and the marking regulations (data/rulesets, `marking`), each with its requirement. An outline is reckoned from the measures, never
 * traced: x is metres to the right and y metres ahead, as the driver sees it, from the end nearest the driver and the middle of what is
 * drawn. A symbol whose measures the documents do not give in full is not here. Pure functions.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/road-symbols', [], () => {
    /** The symbols: what they are drawn as, their size, the marking's number, and whether they have a left one. A `cross` one takes how wide it is across. */
    const SYMBOLS = [
      { id: 'ahead5', draw: 'ahead', size: '5', mark: 'M19', sides: false }, { id: 'ahead75', draw: 'ahead', size: '7.5', mark: 'M19', sides: false },
      { id: 'turn5', draw: 'turn', size: '5', mark: 'M19', sides: true }, { id: 'turn75', draw: 'turn', size: '7.5', mark: 'M19', sides: true },
      { id: 'change75', draw: 'change', size: '7.5', mark: 'M20', sides: true },
      { id: 'yield3', draw: 'yield', size: '3', mark: 'M18', sides: false }, { id: 'yield6', draw: 'yield', size: '6', mark: 'M18', sides: false },
      { id: 'stopline', draw: 'stopline', size: '', mark: 'M13', sides: false, cross: true }, { id: 'giveway', draw: 'giveway', size: '', mark: 'M14', sides: false, cross: true },
      { id: 'crossing', draw: 'crossing', size: '', mark: 'M15', sides: false, cross: true, long: true },
    ];
    const box = (/** @type {number} */ x0, /** @type {number} */ x1, /** @type {number} */ y0, /** @type {number} */ y1) => [[[x0, y0], [x1, y0], [x1, y1], [x0, y1]]];
    /** How many pieces of a width with a gap between them there is room for across. @param {number} span @param {number} wide @param {number} gap */
    const room = (span, wide, gap) => Math.floor((span + gap) / (wide + gap) + 1e-9);
    /** The left edge of each piece, the whole of them in the middle. @param {number} span @param {number} wide @param {number} gap */
    const lefts = (span, wide, gap) => { const n = room(span, wide, gap); const from = -(n * wide + (n - 1) * gap) / 2; return Array.from({ length: Math.max(0, n) }, (_x, i) => from + i * (wide + gap)); };

    /** @type {Record<string, (m: any, o: {span: number, length: number}) => number[][][][]>} each its polygons: an outer ring and its holes */
    const DRAW = {
      ahead: (m) => { const w = m.shaft / 2; const out = w + m.wing; const end = m.stem + m.tip; return [[[[-w, 0], [w, 0], [w, m.stem], [out, m.stem], [0, end], [-out, m.stem], [-w, m.stem]]]]; },
      // An arrow that turns off at 45 degrees: up the inner side, along the bar's underside, round the head and back.
      turn: (m) => {
        const head = m.shaft + m.reach; const under = m.stem + m.reach; const over = m.stem + m.rise + head; const point = under + m.low;
        const ring = [[0, 0], [m.shaft, 0], [m.shaft, m.stem], [head, under], [head, under - m.foot], [head + m.wing, point], [head, over + m.top], [head, over], [0, m.stem + m.rise]]; const mid = (head + m.wing) / 2;
        return [[ring.map(([x, y]) => [x - mid, y])]];
      },
      // The arrow that asks for a change of lane: a straight shaft, both sides then bent by the same radius, to a head whose corners lie at the angle from its point.
      change: (m) => {
        const turned = m.angle * Math.PI / 200; const near = [m.length - m.head, m.head / Math.tan(turned)]; const far = [near[0] - m.base * Math.sin(turned), near[1] - m.base * Math.cos(turned)];
        /** One side of the shaft from where it bends to the back of the head. @param {number} t */
        const side = (t) => {
          const bend = (/** @type {number} */ l) => t - m.radius + Math.sqrt(m.radius ** 2 - (l - m.straight) ** 2); const back = (/** @type {number} */ l) => near[1] + (l - near[0]) * (far[1] - near[1]) / (far[0] - near[0]);
          let [low, high] = [far[0], near[0]]; for (let i = 0; i < 50; i++) { const l = (low + high) / 2; if (bend(l) > back(l)) low = l; else high = l; }
          const out = [[0, t], [m.straight, t]]; for (let i = 1; i <= 6; i++) { const l = m.straight + (low - m.straight) * i / 6; out.push([l, bend(l)]); } return out;
        };
        const ring = side(m.off + m.shaft / 2).concat([near, [m.length, 0], far], side(m.off - m.shaft / 2).reverse()); const mid = (m.off + m.shaft / 2) / 2;
        return [[ring.map(([l, t]) => [mid - t, l])]];
      },
      // A triangle with its point to the driver, its sides as wide lines and filled nearest the base.
      yield: (m) => {
        const half = m.base / 2; const long = m.length; const slope = half / long; const from = m.side * Math.sqrt(1 + slope * slope) / slope; const to = long - m.fill;
        return [[[[0, 0], [half, long], [-half, long]], [[0, from], [-(to - from) * slope, to], [(to - from) * slope, to]]]];
      },
      stopline: (m, o) => [box(-o.span / 2, o.span / 2, 0, m.wide)],
      giveway: (m, o) => lefts(o.span, m.base, m.gap).map((x) => [[[x + m.base / 2, 0], [x + m.base, m.height], [x, m.height]]]),
      crossing: (m, o) => lefts(o.span, m.wide, m.gap).map((x) => box(x, x + m.wide, 0, o.length)),
    };

    /** The symbols a rule set has the measures of. @param {any} marking the set's `marking` */
    const offered = (marking) => SYMBOLS.filter((x) => marking && marking.symbols[x.draw]);
    /** A symbol's measures and what they rest on. @param {any} marking @param {string} id @returns {{measures: any, rule: string, symbol: any}|null} */
    function measuresOf(marking, id) {
      const symbol = SYMBOLS.find((x) => x.id === id); const of = symbol && marking && marking.symbols[symbol.draw];
      return symbol && of ? { symbol, rule: of.rule, measures: symbol.size ? of.by[symbol.size] : of } : null;
    }
    /**
     * A symbol's polygons as the driver sees it. @param {any} marking @param {string} id @param {{side?: 'LEFT'|'RIGHT', span?: number, length?: number}} [o] span: how far across a line across reaches; length: a crossing's along the road
     * @returns {number[][][][]} none when there is no room for a piece
     */
    function drawn(marking, id, o = {}) {
      const got = measuresOf(marking, id); if (!got) return [];
      const out = DRAW[got.symbol.draw](got.measures, { span: o.span || 0, length: o.length || 0 });
      return got.symbol.sides && o.side === 'LEFT' ? out.map((p) => p.map((r) => r.map(([x, y]) => [-x, y]).reverse())) : out;
    }
    /**
     * Polygons laid at a place of a line, straight along it there. @param {any} line data/alignment's @param {number} at @param {number} left how far to the left of the line the symbol's middle lies
     * @param {boolean} against painted for those who drive against the line @param {number[][][][]} polygons
     */
    function placed(line, at, left, against, polygons) {
      const p = line.at(at); const [a, b] = [line.at(Math.max(0, at - 0.01)), line.at(Math.min(line.length, at + 0.01))]; const l = Math.hypot(b.x - a.x, b.y - a.y) || 1; const [ux, uy] = [(b.x - a.x) / l, (b.y - a.y) / l];
      const [x0, y0] = [p.x - uy * left, p.y + ux * left]; const k = against ? -1 : 1;
      return polygons.map((poly) => poly.map((r) => r.map(([x, y]) => [x0 + k * (ux * y + uy * x), y0 + k * (uy * y - ux * x)])));
    }
    /**
     * Where the symbols of a row lie, by how far the first one's near end is from the place chosen, back against those who drive (0 for one alone): the arrows of lanes as many as wanted,
     * the arrows for a change of lane as many as the rules say for the speed, the first with its point at the place where the lane's line ends.
     * @param {any} marking @param {string} id @param {{count?: number, speed?: string}} o @returns {{at: number[], rule: string}}
     */
    function rowOf(marking, id, o) {
      const got = measuresOf(marking, id); const of = got && marking.symbols[got.symbol.draw]; if (!got || !of) return { at: [0], rule: '' };
      if (of.apart) { const n = Math.min(20, Math.max(1, Math.round(o.count || 1))); return { at: Array.from({ length: n }, (_v, i) => i * of.apart.by[got.symbol.size]), rule: n > 1 ? of.apart.rule : '' }; }
      if (of.rows) { const gaps = of.rows.by[o.speed || ''] || []; let at = got.measures.length; return { at: [at].concat(gaps.map((/** @type {number} */ g) => (at += g))), rule: gaps.length ? of.rows.rule : '' }; }
      return { at: [0], rule: '' };
    }
    /** The rows of the table of lines for a kind of road. @param {any} marking @param {string} road */
    const linesOf = (marking, road) => { const x = marking && marking.lines.find((/** @type {any} */ y) => y.road === road); return x ? x.lines : {}; };
    /**
     * The number of the marking a line of the table is (TSFS 2010:171, 2 kap.): a warning line is M3, a whole line M8 wherever it lies, a dashed one along the edge M2 and any other M1.
     * @param {string} painted edge | edgeLeft | edgeRight | centre | warning | lane | ramp @param {Array<number|null>} line [width, dash, gap]
     */
    const numberOf = (painted, line) => (painted === 'warning' ? 'M3' : !line[1] ? 'M8' : painted.startsWith('edge') ? 'M2' : 'M1');
    return { SYMBOLS, offered, measuresOf, drawn, placed, rowOf, linesOf, numberOf };
  });
})();
