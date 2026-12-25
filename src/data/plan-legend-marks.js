// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The designation in a legend's box, cut out of the sheet's picture and read by itself (P-1495). Read with the rest of the sheet the
 * letters are lost: they stand alone, larger than the text, in a frame and on a colour. Here the place to the left of a row is looked
 * through for them, the frame and the colour are left out, and what is left is read as one short line. Dots, crosses and hatching are
 * no letters. Nothing is guessed: a box that cannot be read gives nothing. A row that the catalogue does not know may be any text on the
 * map, so its letters must stand in a box (P-1694). A box that is a cell of a grid, or shares a side with the frame of the sheet, is
 * found by its lines, which are taken away with the hatching before the letters are looked for (P-1721). Letters as thin as the hatching
 * are told from it by the lines' way across the box, and a lone Z, X or O as a capital or a small one by the sheet's other letters (P-1801).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/plan-legend-marks', ['platform/turns'], (turns) => {
    /** How far to the left of a row's text its box may stand and how far over and under its first line, in heights of a line; how high the letters are drawn for the reading; and the most rows read. FAINT: how sure, at most, what was read where hatching was taken away or the case of a letter could not be told: never as sure as what is taken for certain. */
    const FAINT = 75; const LEFT = 12; const OVER = 3; const HIGH = 48; const MOST = 120;
    /** Parts of ink that hang together, by a threshold for the darkness. @param {Float32Array} light @param {number} w @param {number} h @param {(i: number) => boolean} ink */
    function parts(light, w, h, ink) {
      const seen = new Int32Array(w * h); const out = [{ x0: 0, y0: 0, x1: 0, y1: 0, n: 0 }]; const stack = [];
      for (let s = 0; s < w * h; s++) {
        if (seen[s] || !ink(s)) continue; const id = out.length; const p = { x0: w, y0: h, x1: 0, y1: 0, n: 0 }; out.push(p); seen[s] = id; stack.push(s);
        while (stack.length) {
          const i = /** @type {number} */ (stack.pop()); const x = i % w; const y = (i - x) / w; p.n++; if (x < p.x0) p.x0 = x; if (x > p.x1) p.x1 = x; if (y < p.y0) p.y0 = y; if (y > p.y1) p.y1 = y;
          for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const [a, b] = [x + dx, y + dy]; if (a < 0 || b < 0 || a >= w || b >= h) continue; const j = b * w + a; if (!seen[j] && ink(j)) { seen[j] = id; stack.push(j); } }
        }
      }
      return { seen, list: out };
    }
    const median = (light, w, b) => { const l = []; const step = Math.max(1, Math.floor((b.x1 - b.x0) * (b.y1 - b.y0) / 4000)); let k = 0; for (let y = b.y0; y <= b.y1; y++) for (let x = b.x0; x <= b.x1; x++) if (k++ % step === 0) l.push(light[y * w + x]); l.sort((p, q) => p - q); return l.length ? l[l.length >> 1] : 255; };
    /**
     * The cell of straight lines beside a row: between the nearest line over and under it and two lines that go all the way between them.
     * @param {Uint8Array} ink @param {number} w @param {number} h @param {{tall: number, from: number, to: number}} row
     * @returns {{x0: number, y0: number, x1: number, y1: number, inside: number[], lines: Uint8Array}|null} the cell with its lines, the room between them, and which pixels are the lines'
     */
    function cell(ink, w, h, row) {
      const { tall } = row; const thin = Math.max(3, 0.3 * tall); const lines = new Uint8Array(w * h); const down = new Uint16Array(w * h); const across = new Uint16Array(w * h);
      for (let x = 0; x < w; x++) for (let y = 0; y < h;) { if (!ink[y * w + x]) { y++; continue; } let to = y; while (to < h && ink[to * w + x]) to++; for (let k = y; k < to; k++) down[k * w + x] = to - y; y = to; }
      for (let y = 0; y < h; y++) for (let x = 0; x < w;) { if (!ink[y * w + x]) { x++; continue; } let to = x; while (to < w && ink[y * w + to]) to++; for (let k = x; k < to; k++) across[y * w + k] = to - x; x = to; }
      // A pixel of a line that slants a little stands in the row beside.
      const any = (x, y, dx, dy) => ink[y * w + x] || (x >= dx && y >= dy && ink[(y - dy) * w + x - dx]) || (x + dx < w && y + dy < h && ink[(y + dy) * w + x + dx]); const flat = [];
      for (let y = 0; y < h; y++) for (let x = 0; x < w;) {
        if (!any(x, y, 0, 1)) { x++; continue; } let to = x; let n = 0; while (to < w && any(to, y, 0, 1)) { if (down[y * w + to] <= thin) n++; to++; }
        if (to - x >= 1.8 * tall && n >= 0.6 * (to - x)) { const was = flat.find((f) => y - f.y1 <= 1 && x <= f.x1 && to > f.x0); if (was) { was.y1 = y; was.x0 = Math.min(was.x0, x); was.x1 = Math.max(was.x1, to - 1); } else flat.push({ x0: x, x1: to - 1, y0: y, y1: y }); } x = to;
      }
      let best = /** @type {any} */ (null);
      for (const over of flat) for (const under of flat) {
        const high = under.y0 - over.y1; if (high < 1.1 * tall || high > 6 * tall || flat.some((f) => f !== over && f !== under && f.y0 > over.y1 && f.y1 < under.y0 && Math.min(f.x1, over.x1, under.x1) - Math.max(f.x0, over.x0, under.x0) > tall)) continue;
        const shared = Math.min(under.y0, row.to) - Math.max(over.y1, row.from); if (shared < 0.6 * tall) continue; const x0 = Math.max(over.x0, under.x0); const x1 = Math.min(over.x1, under.x1); const up = [];
        for (let x = x0; x <= x1; x++) { let n = 0; let slim = 0; for (let y = over.y1; y <= under.y0; y++) if (any(x, y, 1, 0)) { n++; if (across[y * w + x] <= thin) slim++; } if (n < 0.93 * (high + 1) || slim < 0.6 * n) continue; const was = up[up.length - 1]; if (was && x - was.x1 <= 1) was.x1 = x; else up.push({ x0: x, x1: x }); }
        for (let i = up.length - 1; i > 0; i--) { const wide = up[i].x0 - up[i - 1].x1; if (wide < 1.1 * tall || wide > 9 * tall) continue; if (!best || up[i].x1 > best.x1 + tall || (Math.abs(up[i].x1 - best.x1) <= tall && shared > best.shared)) best = { x0: up[i - 1].x0, x1: up[i].x1, y0: over.y0, y1: under.y1, shared, inside: [up[i - 1].x1, over.y1, up[i].x0, under.y0] }; break; }
      }
      if (!best) return null; const [a, b, c, d] = best.inside;
      for (let y = best.y0; y <= best.y1; y++) for (let x = best.x0; x <= best.x1; x++) if (x <= a || x >= c || y <= b || y >= d) lines[y * w + x] = 1;
      return { x0: best.x0, y0: best.y0, x1: best.x1, y1: best.y1, inside: best.inside, lines };
    }
    /** The ink without thin strokes, when some are clearly thicker: hatching and what of it lies on the letters. @param {Uint8Array} ink @param {number} w @param {number} h @returns {Uint8Array|null} null when all are as thin */
    function thick(ink, w, h) {
      const wide = new Uint16Array(w * h).fill(65535); const ways = [[1, 0], [0, 1], [1, 1], [1, -1]];
      for (const [dx, dy] of ways) for (let i = 0; i < w * h; i++) {
        if (!ink[i]) continue; const x = i % w; const y = (i - x) / w; const [px, py] = [x - dx, y - dy]; if (px >= 0 && py >= 0 && py < h && ink[py * w + px]) continue;
        let n = 0; let [a, b] = [x, y]; while (a < w && b >= 0 && b < h && ink[b * w + a]) { n++; a += dx; b += dy; } const size = Math.round(n * (dx && dy ? Math.SQRT2 : 1)); [a, b] = [x, y]; for (let k = 0; k < n; k++) { const j = b * w + a; if (size < wide[j]) wide[j] = size; a += dx; b += dy; }
      }
      const sizes = []; for (let i = 0; i < w * h; i++) if (ink[i]) sizes.push(wide[i]); if (!sizes.length) return null; sizes.sort((p, q) => p - q);
      // The hatching is most of the strokes; the letters are half as thick again at least.
      const least = Math.max(sizes[Math.floor(sizes.length * 0.3)] * 1.5, 3); const out = new Uint8Array(w * h); let n = 0;
      for (let i = 0; i < w * h; i++) if (ink[i] && wide[i] >= least) { n++; const x = i % w; const y = (i - x) / w; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const [a, b] = [x + dx, y + dy]; if (a >= 0 && b >= 0 && a < w && b < h && ink[b * w + a]) out[b * w + a] = 1; } }
      return n > 8 ? out : null;
    }
    /**
     * The ink without the hatching, told by how it runs and not by its thickness (P-1801): straight lines one way from side to side of the cell. What of a letter
     * a line crosses is kept; a stroke that lies along a line is lost, and too little is left of thin letters under lines both ways to be read.
     * @param {Uint8Array} ink @param {number} w @param {number} h @param {number[]} room left, top, right, bottom of the cell without its frame @param {number} tall @returns {{ink: Uint8Array|null, crossed: boolean}|null} null when there is no hatching; crossed: lines both ways, and nothing is told
     */
    function unhatched(ink, w, h, room, tall) {
      const [l, t, r, b] = [room[0] + 1, room[1] + 1, room[2] - 1, room[3] - 1]; const [cx, cy] = [(l + r) / 2, (t + b) / 2]; const reach = Math.ceil(Math.hypot(r - l, b - t) / 2); const step = Math.PI / 180;
      /** A line across the room at a distance from its middle: where it begins, its way, and its first and last step in the room. */
      const across = (a, o) => {
        const [dx, dy] = [Math.cos(a), Math.sin(a)]; const [x, y] = [cx - dy * o, cy + dx * o]; let from = -reach; let to = reach;
        for (const [at, d, lo, hi] of [[x, dx, l, r], [y, dy, t, b]]) { if (Math.abs(d) < 1e-6) { if (at < lo || at > hi) return null; continue; } const [p, q] = [(lo - at) / d, (hi - at) / d]; from = Math.max(from, Math.min(p, q)); to = Math.min(to, Math.max(p, q)); }
        return to - from > 2 ? { from: Math.ceil(from), to: Math.floor(to), at: (/** @type {number} */ k) => Math.round(y + dy * k) * w + Math.round(x + dx * k) } : null;
      };
      /** The lines one way that go all the way across: how many, how thick, and their ink. */
      const way = (a) => { let sum = 0; let lines = 0; let rows = 0; let last = -9; for (let o = -reach; o <= reach; o++) { const s = across(a, o); if (!s || s.to - s.from < tall) continue; let n = 0; for (let k = s.from; k <= s.to; k++) n += ink[s.at(k)]; if (n < 0.85 * (s.to - s.from + 1)) continue; if (o - last > 2) lines++; last = o; rows++; sum += n; } return { sum: lines >= 3 ? sum : 0, thick: rows / Math.max(1, lines) }; };
      let best = { sum: 0, thick: 0 }; let angle = 0; const tryOne = (a) => { const got = way(a); if (got.sum > best.sum) { best = got; angle = a; } };
      for (let i = 0; i < 180; i++) tryOne(i * step); if (!best.sum) return null; const about = angle; for (let i = -4; i <= 4; i++) tryOne(about + i * step / 4);
      for (let i = 20; i <= 160; i++) if (way(angle + i * step).sum) return { ink: null, crossed: true };
      // Every run that way that begins at a side of the room is a line's, also one that ends where the letters have room around them.
      const mine = new Uint8Array(w * h); const gone = new Uint8Array(w * h);
      for (let o = -reach; o <= reach; o += 0.5) { const s = across(angle, o); if (!s) continue; for (const [first, end, d] of [[s.from, s.to, 1], [s.to, s.from, -1]]) { let miss = 2 - Math.round(0.4 * tall); for (let k = first; d > 0 ? k <= end : k >= end; k += d) { if (ink[s.at(k)]) { mine[s.at(k)] = 1; miss = 0; } else if (++miss > 2) break; } } }
      // The edge of a line goes with it.
      const beside = Math.abs(Math.sin(angle)) > Math.abs(Math.cos(angle)) ? 1 : w; for (let i = beside; i < w * h - beside; i++) if (mine[i]) { gone[i] = 1; if (ink[i - beside]) gone[i - beside] = 1; if (ink[i + beside]) gone[i + beside] = 1; }
      const left = new Uint8Array(w * h); for (let i = 0; i < w * h; i++) left[i] = ink[i] && !gone[i] ? 1 : 0;
      // Where a line crosses a letter's stroke there is ink left on both sides of it.
      const back = []; const looks = Array.from({ length: 8 }, (_x, j) => { const a = j * Math.PI / 8; const over = Math.abs(Math.sin(a - angle)); return { x: Math.cos(a), y: Math.sin(a), far: over < 0.3 ? 0 : Math.ceil(Math.min(8, best.thick + 2) / over + 1.5) }; }).filter((a) => a.far);
      for (let i = 0; i < w * h; i++) {
        if (!gone[i]) continue; const x = i % w; const y = (i - x) / w;
        const side = (a, d) => { for (let k = 1; k <= a.far; k++) { const [p, q] = [Math.round(x + d * a.x * k), Math.round(y + d * a.y * k)]; if (p < 0 || q < 0 || p >= w || q >= h) break; if (left[q * w + p]) return k; } return Infinity; }; if (looks.some((a) => side(a, 1) + side(a, -1) <= a.far)) back.push(i);
      }
      for (const i of back) left[i] = 1; return { ink: left, crossed: false };
    }
    /**
     * The letters beside a row, in a piece of the sheet.
     * @param {Uint8ClampedArray} rgba @param {number} w @param {number} h @param {{tall: number, from: number, to: number, hatched?: boolean}} row the height of a line; hatched: set when the box is hatched and no letters could be told from the hatching; and between which heights in the piece the middle of the letters is
     * @returns {{x: number, y: number, w: number, h: number, ink: Uint8Array, heights: number[], boxed: boolean, faint: boolean}|null} where they stand in the piece, which pixels are theirs, how high each is from the left, whether they stand in a box, and faint: whether hatching was taken from them
     */
    function letters(rgba, w, h, row) {
      const light = new Float32Array(w * h); for (let i = 0; i < w * h; i++) { const a = rgba[4 * i + 3] / 255; light[i] = (0.299 * rgba[4 * i] + 0.587 * rgba[4 * i + 1] + 0.114 * rgba[4 * i + 2]) * a + 255 * (1 - a); }
      const whole = { x0: 0, y0: 0, x1: w - 1, y1: h - 1 }; const { tall } = row;
      const inkOf = (box, least) => (i) => { const x = i % w; const y = (i - x) / w; return light[i] < least && x >= box.x0 && x <= box.x1 && y >= box.y0 && y <= box.y1; };
      const look = (box, deep, only = /** @type {Uint8Array|null} */ (null)) => {
        const got = parts(light, w, h, only ? (i) => !!only[i] : inkOf(box, 0.62 * median(light, w, box))); const list = got.list.map((p, id) => Object.assign(p, { id, w: p.x1 - p.x0 + 1, h: p.y1 - p.y0 + 1 })).slice(1);
        // A dark colour in the box counts as ink at first: its own letters are darker still.
        const full = only ? null : list.filter((p) => p.w > 1.5 * tall && p.h > 1.2 * tall && p.n > 0.5 * p.w * p.h).sort((a, b) => b.x1 - a.x1)[0]; if (full && deep) { const inside = look(full, false); if (inside) return Object.assign(inside, { boxed: full.x0 > 0 && full.x1 < w - 1 }); }
        const middle = (p) => (p.y0 + p.y1) / 2; const frame = list.filter((p) => p.w > 1.5 * tall && p.h > 1.2 * tall && p.n < 0.35 * p.w * p.h && p.y0 < row.to && p.y1 > row.from).sort((a, b) => b.x1 - a.x1)[0];
        const within = (p) => !frame || p === frame || (p.x0 > frame.x0 && p.x1 < frame.x1); const near = list.filter((p) => p !== frame && within(p) && p.x0 > box.x0 && p.x1 < box.x1 && p.y0 > box.y0 && p.y1 < box.y1);
        const big = near.filter((p) => p.h >= 0.45 * tall && p.h <= Math.min(2.4 * tall, frame ? 0.8 * frame.h : Infinity) && p.w <= 2.6 * tall && middle(p) >= row.from && middle(p) <= row.to); if (!big.length) return null;
        const first = big.slice().sort((a, b) => b.x1 - a.x1)[0]; const mine = [first]; const at = { x0: first.x0, y0: first.y0, x1: first.x1, y1: first.y1 }; const add = (p) => { mine.push(p); at.x0 = Math.min(at.x0, p.x0); at.y0 = Math.min(at.y0, p.y0); at.x1 = Math.max(at.x1, p.x1); at.y1 = Math.max(at.y1, p.y1); };
        for (let more = true; more;) { const next = big.find((p) => !mine.includes(p) && Math.min(p.y1, at.y1) - Math.max(p.y0, at.y0) > 0.3 * p.h && at.x0 - p.x1 < 1.3 * tall && p.x0 - at.x1 < 1.3 * tall); more = !!next; if (next) add(next); }
        if (mine.length > 6) return null; const heights = mine.slice().sort((a, b) => a.x0 - b.x0).map((p) => p.h); const high = at.y1 - at.y0 + 1;
        // The dots of an i or the ring of an å; many small marks around are a pattern, and then a lone stroke may be one of them.
        const small = near.filter((p) => !mine.includes(p) && p.n > 3); for (const p of small.filter((q) => q.x0 >= at.x0 - 1 && q.x1 <= at.x1 + 1 && q.y1 >= at.y0 - 0.5 * high && q.y0 <= at.y1 && q.h < 0.4 * high)) add(p);
        if (small.length > 12 && mine.length === 1 && first.h < tall) return null;
        const W = at.x1 - at.x0 + 1; const H = at.y1 - at.y0 + 1; const ink = new Uint8Array(W * H); const own = new Set(mine.map((p) => p.id)); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (own.has(got.seen[(y + at.y0) * w + x + at.x0])) ink[y * W + x] = 1;
        return { x: at.x0, y: at.y0, w: W, h: H, ink, heights, faint: false, boxed: !!frame && frame.x0 > 0 && frame.x1 < w - 1 };
      };
      const first = look(whole, true); if (first && first.boxed) return first;
      // No box by itself: a cell of a grid or of the sheet's frame, without its lines and the hatching in it.
      const least = 0.62 * median(light, w, whole); const ink = new Uint8Array(w * h); for (let i = 0; i < w * h; i++) if (light[i] < least) ink[i] = 1;
      const at = cell(ink, w, h, row); if (!at) return first; const inside = { x0: at.x0, y0: at.y0, x1: at.x1, y1: at.y1 }; const inner = inkOf(inside, 0.62 * median(light, w, inside)); const own = new Uint8Array(w * h); for (let i = 0; i < w * h; i++) if (!at.lines[i] && inner(i)) own[i] = 1;
      const sides = (p) => { let n = 0; for (const [v, e] of [[p.x0, at.x0], [p.y0, at.y0], [at.x1, p.x1], [at.y1, p.y1]]) if (v - e <= Math.max(4, 0.3 * row.tall)) n++; return n; };
      const hatched = parts(light, w, h, (i) => !!own[i]).list.slice(1).filter((p) => sides(p) >= 2 && p.n > row.tall / 2).length > 1; const way = unhatched(own, w, h, at.inside, row.tall); const bare = way && way.ink; if (way && way.crossed) row.hatched = true; let got = bare && look(inside, false, bare);
      // Pieces of ink beside the letters are what is left of a letter that lay along the lines: then the rest is no designation.
      if (bare && got) { let mine = 0; let all = 0; for (const v of got.ink) mine += v; for (let y = Math.max(0, got.y - 2); y < Math.min(h, got.y + got.h + 2); y++) for (let x = Math.max(0, Math.round(got.x - tall)); x < Math.min(w, got.x + got.w + tall); x++) all += bare[y * w + x]; if (all - mine > 0.15 * mine) { got = null; row.hatched = true; } }
      const kept = got || row.hatched ? null : hatched ? thick(own, w, h) : own; if (kept) got = look(inside, false, kept);
      if ((hatched || way) && !got) row.hatched = true;
      return got ? Object.assign(got, { boxed: true, faint: !!way }) : first && !hatched && !way ? first : null;
    }
    /** A designation whose letters that look alike as capitals and small ones are small when they stand clearly lower than the others: the reading of a few letters by themselves has nothing to compare with. @param {string} mark @param {number[]} heights each letter's, from the left */
    function cased(mark, heights) {
      const chars = Array.from(mark); const at = chars.map((c, i) => (/\s/.test(c) ? -1 : i)).filter((i) => i >= 0); if (at.length !== heights.length) return mark; const most = Math.max(...heights);
      at.forEach((i, n) => { if (/[COSVWXZ]/.test(chars[i]) && heights[n] < 0.85 * most) chars[i] = chars[i].toLowerCase(); }); return chars.join('');
    }
    /** The letters that look alike as capitals and small ones; those whose capital is told by its form; and small ones without a stroke up or down. */
    const ALIKE = /^[COSVWXZ]+$/i; const CAPITAL = /[ABDEFGHLMNRT]/; const SMALL = /[aenrm]/;
    /**
     * Whether a designation of letters that look alike as capitals and small ones is one or the other, by how high the sheet's other designations are (P-1801).
     * @param {number} high the letters' height @param {Array<{mark: string, heights: number[]}>} others those read on the sheet
     * @returns {'capital'|'small'|''} '' when the sheet does not tell: too few others, or others of different sizes
     */
    function caseBy(high, others) {
      const of = (kind) => { const l = others.flatMap((o) => { const chars = Array.from(o.mark).filter((c) => !/\s/.test(c)); return chars.length === o.heights.length ? o.heights.filter((_h, i) => kind.test(chars[i])) : []; }).sort((a, b) => a - b); return l.length >= 2 && l[l.length - 1] <= 1.2 * l[0] ? l[l.length >> 1] : 0; };
      const [tall, low] = [of(CAPITAL), of(SMALL)]; const byTall = !tall ? '' : high < 0.82 * tall ? 'small' : high > 0.9 * tall && high < 1.2 * tall ? 'capital' : ''; const byLow = !low ? '' : high > 1.2 * low ? 'capital' : high > 0.85 * low && high < 1.12 * low ? 'small' : '';
      return byTall && byLow && byTall !== byLow ? '' : /** @type {any} */ (byTall || byLow);
    }
    /** The letters black on white with air around, as high as the reading wants them. @param {{w: number, h: number, ink: Uint8Array}} got @returns {HTMLCanvasElement} */
    function drawn(got) {
      const own = document.createElement('canvas'); own.width = got.w; own.height = got.h; const g = /** @type {CanvasRenderingContext2D} */ (own.getContext('2d')); const data = g.createImageData(got.w, got.h); for (let i = 0; i < got.ink.length; i++) { const v = got.ink[i] ? 0 : 255; data.data.set([v, v, v, 255], 4 * i); } g.putImageData(data, 0, 0);
      const k = HIGH / got.h; const out = document.createElement('canvas'); out.width = Math.round(got.w * k) + 2 * HIGH; out.height = 2 * HIGH; const c = /** @type {CanvasRenderingContext2D} */ (out.getContext('2d')); c.fillStyle = '#fff'; c.fillRect(0, 0, out.width, out.height); c.imageSmoothingQuality = 'high'; c.drawImage(own, HIGH, HIGH / 2, got.w * k, HIGH); own.width = 0; return out;
    }
    /**
     * Reads the box of each row, one at a time.
     * @param {HTMLCanvasElement} canvas the sheet @param {Array<{left: number, top: number, bottom: number, tall: number, unknown?: boolean}|null>} rows where each row's text begins, in the sheet's pixels: the first line's top and height and the last line's bottom, null for one that is no row; unknown: only letters in a box count
     * @param {(picture: Blob) => Promise<{words?: any[]}>} read a picture of one short line @param {(text: string) => string} markOf the designation in a text, or ''
     * @param {{halted?: () => boolean, onStep?: (n: number, all: number) => void}} [o] onStep: how many of the boxes with letters are read
     * @returns {Promise<{marks: Array<{mark: string, conf: number, either?: boolean}|null>, unsure: boolean[], left: number}>} one for each row; either: whether its letters are capitals or small ones could not be told; unsure: something stands beside a row of the catalogue's, but it could not be read for certain; left: the boxes with letters that were not read, as there are more than MOST
     */
    async function marks(canvas, rows, read, markOf, o = {}) {
      const out = rows.map(() => /** @type {any} */ (null)); const g = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d')); const halted = o.halted || (() => false); const unsure = rows.map(() => false); const cuts = []; const pace = turns.pace();
      for (const [i, r] of rows.entries()) {
        if (halted()) break; if (!r) continue; if (pace.due()) await pace.rest(); const x = Math.max(0, Math.floor(r.left - LEFT * r.tall)); const y = Math.max(0, Math.floor(r.top - OVER * r.tall)); const w = Math.floor(r.left - 0.25 * r.tall) - x; const h = Math.min(canvas.height, Math.ceil(Math.max(r.bottom, r.top + r.tall) + OVER * r.tall)) - y; if (w < r.tall || h < r.tall) continue;
        const at = /** @type {any} */ ({ tall: r.tall, from: r.top - 0.6 * r.tall - y, to: r.bottom + 0.6 * r.tall - y }); const got = letters(g.getImageData(x, y, w, h).data, w, h, at); if (at.hatched && !r.unknown) unsure[i] = true; if (got && (got.boxed || !r.unknown)) cuts.push({ i, got });
      }
      // The rows that the catalogue knows go first when there are too many.
      cuts.sort((a, b) => Number(!!(/** @type {any} */ (rows[a.i]).unknown)) - Number(!!(/** @type {any} */ (rows[b.i]).unknown))); const now = cuts.slice(0, MOST);
      const others = []; const alike = [];
      for (const [n, { i, got }] of now.entries()) {
        if (halted()) break; if (o.onStep) o.onStep(n, now.length); const picture = drawn(got); const blob = await new Promise((ok, bad) => picture.toBlob((b) => (b ? ok(b) : bad(new Error('canvas'))), 'image/png')); picture.width = 0; if (halted()) break;
        const words = ((await read(/** @type {Blob} */ (blob))).words || []).filter((v) => /[\p{L}\p{N}]/u.test(v.text)); const mark = markOf(cased(words.map((v) => v.text).join(' '), got.heights)); const conf = words.length ? Math.min(...words.map((v) => v.confidence)) : 0;
        // A lone stroke may be what is left of a line.
        if (mark && conf >= (/^[Il1i]$/.test(mark) ? 85 : 60)) { out[i] = { mark, conf: Math.min(Math.round(conf), got.faint ? FAINT : 100) }; if (ALIKE.test(mark) && Math.max(...got.heights) <= 1.15 * Math.min(...got.heights)) alike.push({ i, high: Math.max(...got.heights) }); else others.push({ mark, heights: got.heights }); } else if (!(/** @type {any} */ (rows[i]).unknown)) unsure[i] = true;
      }
      for (const { i, high } of alike) { const is = caseBy(high, others); if (is) out[i].mark = is === 'small' ? out[i].mark.toLowerCase() : out[i].mark.toUpperCase(); else out[i].either = true; }
      return { marks: out, unsure, left: cuts.length - now.length };
    }
    return { letters, cell, cased, caseBy, drawn, marks, FAINT, LEFT, OVER, MOST };
  });
})();
