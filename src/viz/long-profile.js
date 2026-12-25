// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A longitudinal profile on drawing sheets (P-1940): the line and the ground over a table with a row for the station, the heights, the
 * gradients and the plan, in the frame and with the title block of the drawings (viz/plan-sheet), and so in SVG, PDF and DXF. The
 * heights are drawn larger than the lengths, 10 times unless chosen; that changes only y. What one sheet does not hold in the scale
 * chosen goes on to the next. The app's own drawing, no standard's. Units are millimetres on the paper.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/long-profile', ['data/alignment', 'viz/plan-sheet', 'viz/plan-font', 'ui/i18n'], (alignment, planSheet, planFont, i18n) => {
    const t = (/** @type {string} */ k, /** @type {any} */ p) => i18n.t(k, p);
    const SCALES = [100, 200, 250, 500, 1000, 2000, 2500, 4000, 5000, 10000, 20000, 50000]; const RATIOS = [1, 2, 5, 10, 20]; const RATIO = 10; const MOST = 40;
    /** The names of the rows, their height, the room at the edges, over and under what is drawn, and between two places in the table. */
    const NAMES = 25; const ROW = 7; const EDGE = 3; const AIR = 14; const FOOT = 5; const EACH = 15; const BODY = 7; const WORDS = 6.5;
    const ROWS = ['station', 'line', 'ground', 'difference', 'gradient', 'plan'];
    const INK = '#000000'; const THIN = '#9a9a9a'; const GRID = '#dcdcdc'; const EARTH = '#7a5c2e'; const PART = '#5b6770'; const PIPE = '#1f5f9e'; const SOILS = ['#8a6d3b', '#4f6f8f', '#8f4f4f', '#5b7f4f', '#7a5b8f'];
    const num = (/** @type {number} */ v, d = 2) => i18n.formatNumber(v, { minimumFractionDigits: d, maximumFractionDigits: d }); const signed = (/** @type {number} */ v, d = 2) => (v < 0 && Math.abs(v) >= 0.5 / 10 ** d ? '−' : '+') + num(Math.abs(v), d);
    const say = (/** @type {number} */ v) => alignment.stationText(Math.round(v * 100) / 100, (x) => i18n.formatNumber(x)); const steps = (/** @type {number} */ least) => { for (let p = 0.01; ; p *= 10) for (const k of [1, 2, 5]) if (k * p >= least - 1e-9) return k * p; };
    const widthOf = (/** @type {string} */ s, size = WORDS, bold = false) => planFont.widthOf(s, size, bold);
    function cut(/** @type {string} */ text, /** @type {number} */ width) { let s = String(text); if (widthOf(s) <= width) return s; while (s.length > 1 && widthOf(s + '…') > width) s = s.slice(0, -1); return s.length > 1 ? s.trimEnd() + '…' : ''; }

    const soilsOf = (/** @type {any} */ data) => /** @type {string[]} */ ([...new Set(data.layers.map((/** @type {any} */ l) => l.name))]); const soilOf = (/** @type {any} */ data, /** @type {string} */ name) => SOILS[soilsOf(data).indexOf(name) % SOILS.length];

    /** The rows a profile has: one without a line has no gradients and no plan, one without ground none of its rows. @param {any} data */
    const rowsOf = (data) => ROWS.filter((r) => (r === 'ground' ? data.ground.length > 0 : r === 'difference' ? data.ground.length > 0 : r === 'gradient' ? data.vertical.length > 0 : r === 'plan' ? data.plan.length > 0 : true));
    /**
     * The sheets laid out. @param {any} data data/long-profile's @param {{w: number, h: number}} frame @param {{from?: number, to?: number, scale?: number, ratio?: number}} [o] distances in metres
     * @returns {{scale: number, ratio: number, asked: number, k: number, rows: string[], pages: Array<{from: number, to: number, low: number, high: number}>, left: number}} k: millimetres a metre along the line; left: metres that did not get a sheet
     */
    function layout(data, frame, o = {}) {
      const from = Math.max(0, Math.min(data.length, o.from || 0)); let to = o.to === undefined ? data.length : Math.min(data.length, o.to); if (!(to > from)) to = data.length; const rows = rowsOf(data); const w = frame.w - 2 * EDGE - NAMES - 4; const room = frame.h - 2 * EDGE - rows.length * ROW - AIR - FOOT;
      const scale = Number(o.scale) > 0 ? Number(o.scale) : SCALES.find((s) => (to - from) * 1000 / s <= w + 1e-6) || Math.ceil((to - from) * 1000 / w / 1000) * 1000; const k = 1000 / scale; const each = w / k; const pages = [];
      for (let a = from; a < to - 1e-6 && pages.length < MOST; a += each) pages.push(rangeOf(data, a, Math.min(to, a + each)));
      const asked = Number(o.ratio) > 0 ? Number(o.ratio) : RATIO; const tall = pages.reduce((m, p) => Math.max(m, p.high - p.low), 0); let ratio = asked;
      if (tall * k * ratio > room) ratio = RATIOS.slice().reverse().find((r) => r < asked && tall * k * r <= room) || Math.floor(room / tall / k * 100) / 100;
      return { scale, ratio, asked, k, rows, pages, left: Math.max(0, to - from - pages.length * each) };
    }
    /** The heights a stretch needs: the line and the ground whole, and of the rest what tells how it stands to them. @param {any} data @param {number} from @param {number} to */
    function rangeOf(data, from, to) {
      let low = Infinity; let high = -Infinity; const take = (/** @type {number|null} */ z) => { if (z !== null && Number.isFinite(z)) { low = Math.min(low, z); high = Math.max(high, z); } }; const within = (/** @type {number} */ d) => d >= from - 1e-6 && d <= to + 1e-6;
      const n = Math.max(20, Math.min(1000, Math.ceil(to - from))); for (let i = 0; i <= n; i++) { const d = from + (to - from) * i / n; take(data.zOf(d)); take(data.groundAt(d)); } for (const [d, z] of data.ground) if (within(d)) take(z);
      for (const p of data.pipes) for (const run of p.runs) for (const [d, crown, bottom] of run) if (within(d)) { take(crown); take(bottom); }
      if (low === Infinity) { for (const x of data.cuts) if (within(x.from) || within(x.to)) { take(x.low); take(x.high); } if (low === Infinity) { low = 0; high = 1; } }
      const [a, b] = [low, high]; for (const x of data.crossings) if (within(x.at)) { if (x.how === 'over') take(Math.min(x.z + 1, b + 30)); else take(Math.max(x.z - 0.5, a - 15)); } for (const h of data.holes) if (within(h.d)) for (const l of h.layers) take(Math.max(l.bottom, a - 15));
      return { from, to, low: Math.floor(low - 0.2), high: high + 0.2 };
    }
    /** A piece of a line clipped to a box; null outside it. @param {number[]} a @param {number[]} b @param {number[]} box x0, y0, x1, y1 */
    function clip(a, b, box) {
      let u = 0; let v = 1; const dx = b[0] - a[0]; const dy = b[1] - a[1];
      for (const [p, q] of [[-dx, a[0] - box[0]], [dx, box[2] - a[0]], [-dy, a[1] - box[1]], [dy, box[3] - a[1]]]) { if (Math.abs(p) < 1e-12) { if (q < -1e-9) return null; continue; } const r = q / p; if (p < 0) u = Math.max(u, r); else v = Math.min(v, r); } return u > v ? null : [[a[0] + dx * u, a[1] + dy * u], [a[0] + dx * v, a[1] + dy * v]];
    }
    /** The places of the table: even stations with room for their figures, and the sheet's two ends. @param {any} data @param {any} p @param {number} k */
    function marksOf(data, p, k) {
      const step = steps(EACH / k); const s0 = data.stationOf(p.from); const way = data.stationOf(Math.min(data.length, p.from + 0.01)) < s0 ? -1 : 1; const out = [p.from]; const first = way > 0 ? Math.ceil(s0 / step - 1e-6) * step - s0 : s0 - Math.floor(s0 / step + 1e-6) * step;
      for (let d = p.from + first; d <= p.to + 1e-6; d += step) if ((d - p.from) * k > EACH * 0.7 && (p.to - d) * k > EACH * 0.7) out.push(d); if (p.to - p.from > 1e-6) out.push(p.to); return { step, at: out };
    }

    /** @param {any} ctx @param {any} h plan-sheet's help @param {any} data @param {any} got layout's @param {any} p its page */
    function draw(ctx, h, data, got, p) {
      const f = h.frame; const { k } = got; const kz = k * got.ratio; const x0 = f.x + EDGE + NAMES + 2; const x1 = x0 + (p.to - p.from) * k; const right = f.x + f.w - EDGE; const foot = f.y + f.h - EDGE - got.rows.length * ROW; const base = foot - FOOT; const top = f.y + EDGE;
      const X = (/** @type {number} */ d) => x0 + (d - p.from) * k; const Y = (/** @type {number} */ z) => base - (z - p.low) * kz; const box = [x0, top, x1, foot];
      const stroke = (/** @type {string} */ layer, /** @type {string} */ color, /** @type {number} */ width, dash = /** @type {number[]} */ ([])) => { ctx.layer = layer; ctx.strokeStyle = color; ctx.lineWidth = width; ctx.setLineDash(dash); };
      const line = (/** @type {number[]} */ a, /** @type {number[]} */ b) => { ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke(); };
      /** A chain of [d, z]; it breaks where a height is not known. */
      const chain = (/** @type {Array<Array<number|null>>} */ pts) => { let on = false; let last = /** @type {number[]|null} */ (null); ctx.beginPath(); for (const [d, z] of pts) { if (z === null || d === null) { last = null; on = false; continue; } const q = [X(d), Y(z)]; if (last) { const c = clip(last, q, box); if (c) { if (!on || Math.hypot(c[0][0] - last[0], c[0][1] - last[1]) > 1e-6) ctx.moveTo(c[0][0], c[0][1]); ctx.lineTo(c[1][0], c[1][1]); on = true; } else on = false; } last = q; } ctx.stroke(); };
      const text = (/** @type {string} */ s, /** @type {number} */ x, /** @type {number} */ y, o = /** @type {any} */ ({})) => { if (!s) return; ctx.layer = o.layer || 'PROFILE-TEXT'; ctx.font = h.font(o.size || WORDS, o.bold); ctx.fillStyle = o.color || INK; ctx.textAlign = o.align || 'left'; ctx.fillText(s, x, y); ctx.textAlign = 'left'; };
      const segs = (/** @type {number[]} */ l) => { ctx.beginPath(); for (let i = 0; i + 3 < l.length; i += 4) { const c = clip([X(l[i]), Y(l[i + 1])], [X(l[i + 2]), Y(l[i + 3])], box); if (c) { ctx.moveTo(c[0][0], c[0][1]); ctx.lineTo(c[1][0], c[1][1]); } } ctx.stroke(); };
      ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left'; const marks = marksOf(data, p, k);
      // The net: even heights with their figures, and a line up from every place of the table.
      const dz = steps(6 / kz); stroke('PROFILE-GRID', GRID, 0.13); for (let z = Math.ceil(p.low / dz - 1e-6) * dz; Y(z) > top + AIR - 1e-6; z += dz) { line([x0, Y(z)], [x1, Y(z)]); text(signed(z, dz < 0.1 ? 2 : dz < 1 ? 1 : 0), x0 - 1.5, Y(z) + 0.8, { align: 'right' }); stroke('PROFILE-GRID', GRID, 0.13); }
      for (const d of marks.at) line([X(d), top + AIR], [X(d), foot]);
      for (const l of data.layers) { stroke('SOIL', soilOf(data, l.name), 0.25, [4, 1, 1, 1]); segs(l.segs); }
      for (const o of data.holes) if (o.d >= p.from - 1e-6 && o.d <= p.to + 1e-6) hole(o);
      stroke('PROFILE-PARTS', PART, 0.18); for (const c of data.cuts) segs(c.segs);
      if (data.ground.length) { stroke('GROUND', EARTH, 0.35, [3, 1.2]); chain(data.ground); }
      for (const q of data.pipes) { stroke('PIPES', PIPE, 0.35); for (const run of q.runs) { chain(run.map((/** @type {number[]} */ r) => [r[0], r[1]])); chain(run.map((/** @type {number[]} */ r) => [r[0], r[2]])); } }
      if (data.line) { stroke('PROFILE-LINE', INK, 0.6); const pts = new Set([p.from, p.to]); const n = Math.ceil((p.to - p.from) * k / 1); for (let i = 1; i < n; i++) pts.add(p.from + (p.to - p.from) * i / n); for (const v of data.vertical) for (const d of [v.from, v.from + v.length]) if (d > p.from && d < p.to) pts.add(d); chain(Array.from(pts).sort((a, b) => a - b).map((d) => [d, data.zOf(d)])); }
      ctx.setLineDash([]); if (data.line) for (const v of data.vertical) for (const d of [v.from, v.from + v.length]) if (d >= p.from - 1e-6 && d <= p.to + 1e-6 && data.zOf(d) !== null) { ctx.layer = 'PROFILE-LINE'; ctx.fillStyle = INK; ctx.beginPath(); ctx.arc(X(d), Y(data.zOf(d)), 0.7, 0, 2 * Math.PI); ctx.fill(); }
      labels(); table();

      function hole(/** @type {any} */ o) {
        const x = X(o.d); ctx.setLineDash([]); const tip = o.layers[0]; stroke('SOIL', INK, 0.25); const c = clip([x, Y(tip.top)], [x, Y(o.layers[o.layers.length - 1].bottom)], box); if (c) line(c[0], c[1]);
        for (const l of o.layers) { for (const z of [l.top, l.bottom]) if (Y(z) <= foot && Y(z) >= top) { stroke('SOIL', INK, 0.25); line([x - 1, Y(z)], [x + 1, Y(z)]); } const tall = Math.min(foot, Y(l.bottom)) - Math.max(top, Y(l.top)); if (tall > 2.4) text(l.name, x + 1.4, Math.max(top, Y(l.top)) + tall / 2 + 0.8, { layer: 'SOIL' }); }
      }
      /** The words of what crosses, over it or in the room over the net, none on another. */
      function labels() {
        const taken = /** @type {number[][]} */ ([]); const free = (/** @type {number[]} */ b) => taken.every((a) => b[2] <= a[0] || b[0] >= a[2] || b[3] <= a[1] || b[1] >= a[3]);
        for (const c of data.crossings) {
          if (c.at < p.from - 1e-6 || c.at > p.to + 1e-6) continue; const over = c.how === 'over'; const words = [[c.name || c.cls, c.n > 1 ? `(+${c.n - 1})` : ''].filter(Boolean).join(' '), t(over ? 'longprofile.over' : 'longprofile.under', { z: signed(c.z) }) + (over && c.free !== null ? ', ' + t('longprofile.free', { m: num(c.free) }) : '')];
          const own = data.cuts.find((/** @type {any} */ x) => c.at >= x.from - 1e-6 && c.at <= x.to + 1e-6 && Math.abs((over ? x.low : x.high) - c.z) < 0.02); const end = own ? (over ? own.high : own.low) : c.z; const wide = Math.max(...words.map((w) => widthOf(w))) + 1; const x = Math.min(Math.max(X(c.at) - wide / 2, x0), right - wide); const tall = 2.7 * words.length + 0.6; let y = over ? Math.max(top + tall, Y(end) - (own ? 1.5 : 3)) : Math.min(foot - 0.5, Y(end) + (own ? 1.5 : 3) + tall); const way = over ? -1.5 : 1.5; const from = y; let ok = false;
          for (let n = 0; n < 60 && !ok; n++) { if (free([x, y - tall, x + wide, y])) ok = true; else { y += way; if (y - tall < top || y > foot - 0.5) break; } } if (!ok) { for (y = from - way; y - tall >= top && y <= foot - 0.5; y -= way) if (free([x, y - tall, x + wide, y])) { ok = true; break; } } if (!ok) y = from;
          taken.push([x, y - tall, x + wide, y]); stroke('PROFILE-TEXT', THIN, 0.13); const to = Math.max(top, Math.min(foot, Y(end))); line([X(c.at), to], [X(c.at), over ? Math.min(y, to) : Math.max(y - tall, to)]); words.forEach((w, i) => text(w, x + 0.5, y - tall + 2.6 * (i + 1)));
        }
        for (const q of data.pipes) if (q.name && data.line) { const run = q.runs[0]; const r = run.find((/** @type {number[]} */ a) => a[0] >= p.from && a[0] <= p.to); const b = r ? [X(r[0]) + 1, Y(r[2]) + 0.8, X(r[0]) + 1 + widthOf(q.name), Y(r[2]) + 3.4] : null; if (b && b[3] < foot && b[2] < right && free(b)) { taken.push(b); text(q.name, b[0], b[3] - 0.5, { color: PIPE }); } }
      }
      function table() {
        ctx.setLineDash([]); const left = f.x + EDGE; got.rows.forEach((/** @type {string} */ r, /** @type {number} */ i) => {
          const y = foot + i * ROW; stroke('PROFILE-TABLE', INK, i ? 0.18 : 0.35); line([left, y], [right, y]); text(t('longprofile.row.' + r + (!data.line && (r === 'line' || r === 'difference') ? '.pipe' : '')), left + 1, y + ROW / 2 + 0.9, { size: BODY });
          if (r === 'gradient' || r === 'plan') { stretches(r, y); return; }
          for (const d of marks.at) { const z = data.zOf(d); const g = data.groundAt(d); const s = r === 'station' ? (data.line ? say(data.stationOf(d)) : num(d, 1)) : r === 'line' ? (z === null ? '' : num(z)) : r === 'ground' ? (g === null ? '' : num(g)) : z === null || g === null ? '' : signed(z - g); const w = widthOf(s); text(s, Math.max(x0, Math.min(right - w, X(d) - w / 2)), y + ROW / 2 + 0.8); }
        });
        stroke('PROFILE-TABLE', INK, 0.35); const y = foot + got.rows.length * ROW; line([left, y], [right, y]); line([x0 - 1, foot], [x0 - 1, y]);
      }
      /** The line's own parts: how it falls or how it bends, each over its stretch. */
      function stretches(/** @type {string} */ r, /** @type {number} */ y) {
        for (const s of r === 'gradient' ? data.vertical : data.plan) {
          const a = Math.max(p.from, s.from); const b = Math.min(p.to, s.from + s.length); if (b - a < 1e-6) continue; stroke('PROFILE-TABLE', INK, 0.18); for (const d of [a, b]) line([X(d), y], [X(d), y + ROW]);
          const words = r === 'gradient' ? gradientWords(s) : planWords(s); const wide = (b - a) * k; const fit = words.find((w) => widthOf(w) <= wide - 1.5) || (wide > 8 ? cut(words[words.length - 1], wide - 1.5) : ''); text(fit, (X(a) + X(b)) / 2, y + ROW - 1.6, { align: 'center' });
          const [g0, g1] = r === 'gradient' ? [s.g0, s.g1] : [bend(s.k0), bend(s.k1)]; const m = y + 2; stroke('PROFILE-TABLE', INK, 0.18); if (r === 'plan') { line([X(a), m - g0 * 1.2], [X(b), m - g1 * 1.2]); } else if (s.type === 'CONSTANTGRADIENT') { const up = Math.sign(Math.round(s.g0 * 1e6)); line([X(a), m + up], [X(b), m - up]); }
        }
      }
    }
    const bend = (/** @type {number} */ k) => (Math.abs(k || 0) < 1e-9 ? 0 : Math.sign(k));
    /** @param {any} s a segment in profile @returns {string[]} the longest first */
    function gradientWords(s) {
      const p = (/** @type {number} */ g) => signed(g * 100, 2) + ' %'; if (s.type === 'CONSTANTGRADIENT' || Math.abs(s.g1 - s.g0) < 1e-9) return [`${p(s.g0)}, ${num(s.length, 1)} m`, p(s.g0)];
      const r = 'R ' + i18n.formatNumber(Math.round(Math.abs(s.radius || s.length / (s.g1 - s.g0)))); return [t(s.g1 > s.g0 ? 'longprofile.sag' : 'longprofile.crest', { r }), r];
    }
    /** @param {any} s a segment in plan */
    function planWords(s) {
      if (s.type === 'CIRCULARARC' || (s.k0 && s.k0 === s.k1)) { const r = 'R ' + i18n.formatNumber(Math.round(Math.abs(1 / (s.k0 || s.k1)) * 10) / 10); return [`${r} ${t(s.k0 > 0 ? 'longprofile.left' : 'longprofile.right')}, ${num(s.length, 1)} m`, r]; }
      const w = t('align.type.' + s.type); return [`${w}, ${num(s.length, 1)} m`, w];
    }

    /**
     * The profile's sheets as the options of viz/plan-sheet.build. @param {any} data data/long-profile's
     * @param {{from?: number, to?: number, scale?: number, ratio?: number, paper?: string, titleOf: (what: string) => any[], notes?: string[]}} o @returns {Promise<any[]>}
     */
    async function sheetsOf(data, o) {
      await planFont.load(); const paper = planSheet.PAPERS[/** @type {string} */ (o.paper)] ? /** @type {string} */ (o.paper) : 'A3'; const frame = planSheet.frameOf(paper); const got = layout(data, frame, o); const name = [t('longprofile.title'), data.name].filter(Boolean).join(' '); const n = (/** @type {number} */ v) => i18n.formatNumber(v, { maximumFractionDigits: 2 });
      const said = [t('longprofile.scales', { along: n(got.scale), up: n(got.scale / got.ratio) }), t('longprofile.larger', { n: n(got.ratio) })].concat(got.ratio !== got.asked ? [t('longprofile.lowered', { n: n(got.asked) })] : [], got.left > 0.01 ? [t('longprofile.rest', { m: n(got.left) })] : []);
      const no = []; if (data.line && data.zOf(0) === null && data.zOf(data.length / 2) === null) no.push(t('longprofile.noheight')); if (!data.ground.length) no.push(t('longprofile.noground'));
      const signs = /** @type {Array<[boolean, string, (ctx: any, w: number, h: number) => void]>} */ ([[!!data.line, 'line', key(INK, 0.6)], [data.ground.length > 0, 'ground', key(EARTH, 0.35, [3, 1.2])], [data.cuts.length > 0, 'parts', key(PART, 0.18)], [data.pipes.length > 0, 'pipes', key(PIPE, 0.35)], [data.layers.length > 0, 'layers', key(SOILS[0], 0.25, [4, 1, 1, 1])], [data.holes.length > 0, 'holes', key(INK, 0.25)]]);
      const items = signs.filter(([on]) => on).map(([, k, go]) => ({ alt: t('longprofile.key.' + k), text: t('longprofile.key.' + k), draw: go })); const soils = soilsOf(data).filter(Boolean).map((s) => ({ alt: s, text: s, draw: key(soilOf(data, s), 0.25, [4, 1, 1, 1]) }));
      return got.pages.map((p, i) => ({ rows: [], info: {}, title: name, paper, scale: 1000, grid: false, ground: [],
        site: { focus: [0, 0, frame.w, frame.h], scale: false, north: false, declaration: [], page: t('drawing.page', { n: i + 1, of: got.pages.length }), alt: t('longprofile.alt', { name: data.name, from: say(data.stationOf(p.from)), to: say(data.stationOf(p.to)) }), title: o.titleOf(name),
          sections: [{ heading: name, lines: [data.line ? t('longprofile.span', { from: say(data.stationOf(p.from)), to: say(data.stationOf(p.to)) }) : t('longprofile.span.pipe', { m: num(data.length, 1) })].concat(said, no, o.notes || []) }, { heading: t('longprofile.keys'), items: items.concat(soils.length > 1 ? soils : []) }], draw: (/** @type {any} */ ctx, /** @type {any} */ _toMm, /** @type {any} */ h) => draw(ctx, h, data, got, p) },
        label: got.pages.length > 1 ? `${name} (${i + 1}/${got.pages.length})` : name,
        facts: { profile: { from: p.from, to: p.to, low: p.low, scale: got.scale, ratio: got.ratio, asked: got.asked, k: got.k, rows: got.rows, marks: marksOf(data, p, got.k).at, crossings: data.crossings.filter((/** @type {any} */ c) => c.at >= p.from && c.at <= p.to), pages: got.pages.length, pipes: data.pipes.length, holes: data.holes.length, layers: data.layers.length } } }));
    }
    const key = (/** @type {string} */ color, /** @type {number} */ width, dash = /** @type {number[]} */ ([])) => (/** @type {any} */ ctx, /** @type {number} */ w, /** @type {number} */ h) => { ctx.setLineDash(dash); ctx.strokeStyle = color; ctx.lineWidth = width; ctx.beginPath(); ctx.moveTo(0.5, h / 2); ctx.lineTo(w - 0.5, h / 2); ctx.stroke(); ctx.setLineDash([]); };
    return { SCALES, RATIOS, RATIO, layout, clip, marksOf, sheetsOf };
  });
})();
