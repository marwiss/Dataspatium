// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * How another drawing looks, read out of an underlay (P-2833, B-412; data/underlays): the pens of what is cut, of doors and windows and of
 * what is seen, the ink, what fills the walls, and the texts' height, width and slant, as a look for the model's own drawings
 * (data/model-drawings `look`; viz/model-sheets draws after it). A PDF page is read from what it draws, in millimetres of paper; a DXF drawing from its
 * tables and objects, whose texts and hatchings are as large as the building and need the scale they are to be printed in. A scan has no pens and is refused.
 *
 * What is a wall comes from the layers' names, or from what data/drawing-parts finds likely (`sure` false, and said). What a file does not say is left out
 * and said, never guessed: a DXF whose widths are set when it is printed has none. No other typeface is taken in: the name is told, and its width and slant are followed.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/drawing-look', ['data/model', 'data/underlays', 'data/underlay-drawing', 'data/drawing-parts', 'data/model-drawings', 'viz/plan-font', 'ui/i18n'], (model, underlays, reading, parts, drawings, planFont, i18n) => {
    const say = (/** @type {string} */ k, /** @type {any} */ p = undefined) => i18n.t('drawing.look.' + k, p);
    const MM = 72 / 25.4;
    /** The capitals' share of a type's size; the least share of the lines a pen has to count; the fewest lines of a hatching; the least filled area (mm²). */
    const CAP = 0.7; const SHARE = 0.05; const HATCH_LINES = 12; const FILLED = 20;
    /** The roles of data/drawing-parts whose lines are cut heavy, cut fine, or no part of the building seen. */
    const HEAVY = ['wall', 'column']; const OPEN = ['door', 'window']; const APART = ['grid', 'label', 'space'];
    const HATCHED = /hatch|patt|skraff|fyll|fill/i;
    /** Between two looks at the clock, and how long one turn may take (ms). */
    const LOOK = 100000; const TURN = 12;
    const round = (/** @type {number} */ v, d = 100) => Math.round(v * d) / d;
    const rest = () => new Promise((r) => setTimeout(r, 0));

    /** The key with the most, and its share. @param {Map<any, number>} map @returns {{key: any, n: number, share: number}|null} */
    function most(map) {
      let key = null; let n = 0; let sum = 0; for (const [k, v] of map) { sum += v; if (v > n) { n = v; key = k; } }
      return n > 0 ? { key, n, share: n / sum } : null;
    }
    const add = (/** @type {Map<any, number>} */ map, /** @type {any} */ key, /** @type {number} */ n) => map.set(key, (map.get(key) || 0) + n);
    const median = (/** @type {number[]} */ list) => { const s = list.slice().sort((a, b) => a - b); return s.length ? s[s.length >> 1] : null; };

    /**
     * The hatching among straight lines: the angle most of them have, a second one that has nearly as many, and how far they lie apart; null
     * when the lines are not evenly spaced. @param {number[][]} lines [x1, y1, x2, y2] in millimetres
     */
    function hatchingOf(lines) {
      const by = new Map(); for (const l of lines) { const a = ((Math.round((Math.atan2(l[3] - l[1], l[2] - l[0]) * 180) / Math.PI) % 180) + 180) % 180; if (!by.has(a)) by.set(a, []); by.get(a).push(l); }
      const order = Array.from(by).sort((x, y) => y[1].length - x[1].length).filter(([, list]) => list.length >= HATCH_LINES);
      if (!order.length) return null;
      const [angle, all] = order[0]; const u = [Math.cos((angle * Math.PI) / 180), Math.sin((angle * Math.PI) / 180)];
      const set = all.slice(0, 5000).map((l) => { const s = [l[0] * u[0] + l[1] * u[1], l[2] * u[0] + l[3] * u[1]]; return { at: ((l[1] + l[3]) * u[0] - (l[0] + l[2]) * u[1]) / 2, from: Math.min(...s), to: Math.max(...s) }; }).sort((a, b) => a.at - b.at);
      const gaps = new Map(); let n = 0;
      for (let i = 0; i < set.length; i++) {
        for (let j = i + 1; j < set.length && set[j].at - set[i].at <= 20; j++) {
          const gap = set[j].at - set[i].at; if (gap < 0.15 || Math.min(set[i].to, set[j].to) - Math.max(set[i].from, set[j].from) < 0.3 * Math.min(set[i].to - set[i].from, set[j].to - set[j].from)) continue;
          add(gaps, round(gap, 20), 1); n++; break;
        }
      }
      const best = most(gaps); if (!best || n < HATCH_LINES / 2) return null;
      // A gap that falls between two steps of the count is told in both.
      const near = Array.from(gaps).filter(([g]) => Math.abs(g - best.key) < 0.06); const got = near.reduce((s, [, v]) => s + v, 0); if (got < 0.5 * n) return null;
      const second = order[1] && order[1][1].length >= 0.6 * all.length ? [order[1][0]] : [];
      return { angles: [angle].concat(second), spacing: round(near.reduce((s, [g, v]) => s + g * v, 0) / got), lines: all.length };
    }

    /**
     * The look out of what was counted. @param {{pens: Map<string, Map<string, number>>, fills: Map<string, number>, hatching: any, hatchPen: string|null, walls: boolean}} c pens by 'cut', 'open', 'seen' and 'all': 'width|colour' to length
     * @param {string[]} notes
     */
    function lookFrom(c, notes) {
      const look = /** @type {any} */ ({}); const of = (/** @type {string} */ role) => { const m = most(c.pens.get(role) || new Map()); return m ? { w: Number(String(m.key).split('|')[0]), color: String(m.key).split('|')[1] } : null; };
      let cut = c.walls ? of('cut') : null; const all = c.pens.get('all') || new Map(); const sum = Array.from(all.values()).reduce((a, b) => a + b, 0);
      if (!cut && !c.walls) { const heavy = Array.from(all).filter(([, n]) => n >= SHARE * sum).map(([k]) => ({ w: Number(k.split('|')[0]), color: k.split('|')[1] })).sort((a, b) => b.w - a.w)[0]; if (heavy) { cut = heavy; notes.push(say('note.guessed')); } }
      const open = of('open'); let seen = of('seen');
      if (!seen) { const thin = new Map(Array.from(all).filter(([k, n]) => n >= SHARE * sum && (!cut || Number(k.split('|')[0]) < cut.w))); const m = most(thin); if (m) seen = { w: Number(m.key.split('|')[0]), color: m.key.split('|')[1] }; }
      if (cut && cut.w > 0) look.cut = cut.w; if (open && open.w > 0) look.open = open.w; if (seen && seen.w > 0) look.seen = seen.w;
      const ink = cut && /^#[0-9a-f]{6}$/.test(cut.color) ? cut.color : ''; if (ink && ink !== '#000000') look.ink = ink;
      const fill = most(c.fills);
      if (fill) { look.fill = 'solid'; if (/^#[0-9a-f]{6}$/.test(fill.key) && fill.key !== (ink || '#000000')) look.fillColor = fill.key; } else if (c.hatching) {
        look.fill = 'lines'; look.angles = c.hatching.angles; look.spacing = c.hatching.spacing; const [w, color] = String(c.hatchPen || '').split('|'); if (Number(w) > 0) look.hatch = Number(w); if (/^#[0-9a-f]{6}$/.test(color || '') && color !== (ink || '#000000')) look.fillColor = color;
      } else if (c.walls) look.fill = 'none'; else notes.push(say('note.fill'));
      return look;
    }
    /** The texts' height, width and slant. @param {Array<{mm: number, text: string, font: string, wide: number|null, slant?: boolean}>} letters mm the type's size on paper @param {any} look @param {string[]} notes */
    function lettersInto(letters, look, notes) {
      if (!letters.length) return { text: null, font: null };
      const sizes = new Map(); const fonts = new Map(); const slants = new Map();
      for (const x of letters) { const n = x.text.length; add(sizes, round(x.mm * CAP, 10), n); add(fonts, x.font, n); add(slants, !!x.slant || /ital|obli|slant|kursiv/i.test(x.font), n); }
      const font = String((most(fonts) || { key: '' }).key || ''); const text = (most(sizes) || { key: null }).key;
      const wide = median(letters.filter((x) => x.font === font && x.wide).map((x) => Number(x.wide)));
      if (wide && wide < 0.97) look.wide = Math.max(0.5, round(wide)); else if (wide && wide > 1.05) notes.push(say('note.wide', { n: i18n.formatNumber(Math.round(wide * 100)) }));
      if ((most(slants) || { key: false }).key) look.italic = true;
      if (font && !/arial|helvetica|liberation ?sans/i.test(font)) notes.push(say('note.font', { name: font }));
      return { text: text === null ? null : Math.max(1, Math.min(20, text)), font: font || null };
    }

    // ---------------------------------------------------------------------------- a page
    async function ofPage(/** @type {any} */ item, /** @type {any} */ got) {
      const notes = /** @type {string[]} */ ([]); const { source, look: pens } = got; const [w, h] = source.size.map((/** @type {number} */ v) => v / MM);
      const session = await parts.open(source, underlays.transformOf(item).factor); let layers;
      try { layers = new Map(session.summary.layers.map((/** @type {any} */ x) => [x.name, x.guess || ''])); } finally { session.close(); }
      const roles = Array.from(layers.values()); const main = roles.includes('wall') ? ['wall'] : HEAVY; const walls = roles.some((r) => main.includes(r));
      const sure = walls && Array.from(layers).every(([name, role]) => !main.includes(role) || parts.guess(name, false) === role); if (walls && !sure) notes.push(say('note.guessed'));
      const c = { pens: new Map(['cut', 'open', 'seen', 'all'].map((k) => [k, new Map()])), fills: new Map(), hatching: /** @type {any} */ (null), hatchPen: /** @type {string|null} */ (null), walls };
      const skew = { own: /** @type {any[]} */ ([]), all: /** @type {any[]} */ ([]) }; let filled = 0; let since = Date.now();
      for (let i = 0; i < source.items.length; i++) {
        if (i % 5000 === 0 && Date.now() - since > TURN) { await rest(); since = Date.now(); }
        const it = source.items[i]; const pen = pens.pens[pens.of[i]]; if (!pen || !it.pts || it.pts.length < 2) continue;
        const role = layers.get(it.layer) || ''; const pts = it.pts.map((/** @type {number[]} */ p) => [p[0] / MM, p[1] / MM]);
        if (pen.fill) {
          let area = 0; for (let k = 0; k < pts.length; k++) { const a = pts[k]; const b = pts[(k + 1) % pts.length]; area += a[0] * b[1] - b[0] * a[1]; }
          if (main.includes(role)) { add(c.fills, pen.color, Math.abs(area) / 2); filled += Math.abs(area) / 2; } continue;
        }
        const box = [0, 1].map((k) => Math.max(...pts.map((/** @type {number[]} */ p) => p[k])) - Math.min(...pts.map((/** @type {number[]} */ p) => p[k])));
        // The sheet's own frame is no line of the building.
        if (box[0] > 0.7 * w || box[1] > 0.7 * h) continue;
        let len = 0; for (let k = 1; k < pts.length; k++) len += Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]); if (it.closed) len += Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]);
        const key = pen.w + '|' + pen.color;
        if (pts.length === 2 && Math.min(box[0], box[1]) > 0.05 * len) { const x = { line: pts[0].concat(pts[1]), key, len }; skew.all.push(x); if (main.includes(role) || HATCHED.test(it.layer)) skew.own.push(x); if (HATCHED.test(it.layer)) continue; }
        if (APART.includes(role)) continue;
        add(/** @type {any} */ (c.pens.get('all')), key, len); if (main.includes(role)) add(/** @type {any} */ (c.pens.get('cut')), key, len); else if (OPEN.includes(role)) add(/** @type {any} */ (c.pens.get('open')), key, len); else if (!role && walls) add(/** @type {any} */ (c.pens.get('seen')), key, len);
      }
      if (filled < FILLED) c.fills.clear();
      for (const list of [skew.own, skew.all]) {
        const hatching = c.hatching || c.fills.size ? null : hatchingOf(list.map((x) => x.line)); if (!hatching) continue;
        const its = list.filter((x) => { const a = ((Math.round((Math.atan2(x.line[3] - x.line[1], x.line[2] - x.line[0]) * 180) / Math.PI) % 180) + 180) % 180; return hatching.angles.includes(a); });
        const by = new Map(); for (const x of its) add(by, x.key, x.len); c.hatching = hatching; c.hatchPen = (most(by) || { key: null }).key; if (list === skew.all) notes.push(say('note.hatch'));
        // The hatching's lines are not what the building's pens are counted from.
        for (const m of c.pens.values()) for (const [k, n] of by) if (m.has(k)) m.set(k, Math.max(0, m.get(k) - n));
      }
      const look = lookFrom(c, notes); await planFont.load(); const letters = pens.letters.map((/** @type {any} */ x) => ({ mm: x.h / MM, text: x.text, font: x.font, wide: x.text.trim().length >= 3 ? x.w / MM / (planFont.widthOf(x.text, x.h, /bold|black|heavy/i.test(x.font)) || Infinity) : null }));
      if (!letters.length) notes.push(say('note.notext'));
      return { look, ...lettersInto(letters, look, notes), sure, notes };
    }

    // ---------------------------------------------------------------------------- a DXF drawing
    /** The colour numbers that are the same on every screen and paper: black or white, and the greys; the others are pens' numbers, whose ink is chosen when it is printed. */
    const GREYS = { 8: '#808080', 9: '#c0c0c0', 250: '#333333', 251: '#505050', 252: '#696969', 253: '#828282', 254: '#bebebe', 255: '#ffffff' };
    /**
     * The tables and objects of a DXF text with only the values a look needs. @param {string} text
     * @returns {Promise<{layers: Map<string, any>, styles: Map<string, any>, objects: any[]}>}
     */
    async function scan(text) {
      const layers = new Map(); const styles = new Map(); const objects = /** @type {any[]} */ ([]); let at = 0; let n = 0; let since = Date.now(); let now = /** @type {any} */ (null);
      const keep = () => {
        const x = now; now = null; if (!x) return;
        if (x.type === 'LAYER') layers.set(x.name, x); else if (x.type === 'STYLE') styles.set(String(x.name).toUpperCase(), x); else if (objects.length < 2e6) { if (x.pts && x.pts.length === 1 && x.end[0] !== undefined) x.pts.push(x.end); objects.push(x); }
      };
      const TYPES = ['LAYER', 'STYLE', 'LINE', 'LWPOLYLINE', 'ARC', 'CIRCLE', 'HATCH', 'TEXT', 'MTEXT', 'SOLID'];
      const next = () => { const e = text.indexOf('\n', at); const v = text.slice(at, e < 0 ? text.length : e); at = e < 0 ? text.length : e + 1; return v.endsWith('\r') ? v.slice(0, -1) : v; };
      while (at < text.length) {
        if (++n % LOOK === 0 && Date.now() - since > TURN) { await rest(); since = Date.now(); }
        const code = parseInt(next(), 10); const v = next(); if (code === 0) { keep(); const type = v.trim(); if (TYPES.includes(type)) now = { type, layer: '0', pts: [], end: [], angles: [], offs: [] }; continue; }
        if (!now) continue; const num = Number(v);
        if (now.type === 'LAYER' || now.type === 'STYLE') { if (code === 2) now.name = v; else if (code === 3) now.font = v; else if (code === 1000 && !now.face) now.face = v; else if (code === 41 || code === 50 || code === 62 || code === 370 || code === 420) now[code] = num; continue; }
        if (code === 8) now.layer = v; else if (code === 62 || code === 370 || code === 420 || code === 67) now[code] = num; else if (code === 10) now.pts.push([num, 0]); else if (code === 20) { const p = now.pts[now.pts.length - 1]; if (p) p[1] = num; } else if (now.type === 'LINE') { if (code === 11) now.end[0] = num; else if (code === 21) now.end[1] = num; } else if (now.type === 'HATCH') {
          if (code === 2) now.pattern = v; else if (code === 70) now.solid = num === 1; else if (code === 53) now.angles.push(num); else if (code === 45) now.offs.push([num, 0]); else if (code === 46) { const p = now.offs[now.offs.length - 1]; if (p) p[1] = num; }
        } else if (code === 1 && now.text === undefined) now.text = v; else if (code === 7) now.style = v; else if (code === 40 || code === 41 || code === 50 || code === 51 || code === 70) now[code] = num;
      }
      keep(); return { layers, styles, objects };
    }
    async function ofDxf(/** @type {any} */ item, /** @type {string} */ text, /** @type {number|null} */ scale) {
      const notes = /** @type {string[]} */ ([]); const { layers, styles, objects } = await scan(text); const k = scale ? (underlays.transformOf(item).factor * 1000) / scale : null;
      const roleOf = new Map(); const role = (/** @type {string} */ name) => { if (!roleOf.has(name)) roleOf.set(name, parts.guess(name, false)); return roleOf.get(name); };
      const drawn = objects.filter((x) => !x[67]); const main = drawn.some((x) => role(x.layer) === 'wall') ? ['wall'] : HEAVY; const walls = drawn.some((x) => main.includes(role(x.layer)));
      const ofLayer = (/** @type {any} */ x, /** @type {number} */ code) => (layers.get(x.layer) || {})[code];
      const width = (/** @type {any} */ x) => { const own = x[370]; const v = own === undefined || own === -1 ? ofLayer(x, 370) : own; return v >= 0 ? v / 100 : null; };
      const colour = (/** @type {any} */ x) => { const real = x[420] !== undefined ? x[420] : x[62] === undefined || x[62] === 256 ? ofLayer(x, 420) : undefined; if (real >= 0) return '#' + (real & 0xffffff).toString(16).padStart(6, '0'); const n = x[62] === undefined || x[62] === 256 ? Math.abs(ofLayer(x, 62) || 7) : x[62]; return GREYS[/** @type {keyof GREYS} */ (n)] || ''; };
      const c = { pens: new Map(['cut', 'open', 'seen', 'all'].map((x) => [x, new Map()])), fills: new Map(), hatching: /** @type {any} */ (null), hatchPen: /** @type {string|null} */ (null), walls };
      let widths = 0; const hatches = /** @type {any[]} */ ([]);
      for (const x of drawn) {
        const r = role(x.layer);
        if (x.type === 'HATCH') { hatches.push(x); continue; } if (x.type === 'SOLID' || x.type === 'TEXT' || x.type === 'MTEXT') continue;
        let len = 0; if (x.type === 'ARC' || x.type === 'CIRCLE') len = (x[40] || 0) * (x.type === 'CIRCLE' ? 2 * Math.PI : ((((x[51] || 0) - (x[50] || 0)) % 360 + 360) % 360) * Math.PI / 180);
        else { for (let i = 1; i < x.pts.length; i++) len += Math.hypot(x.pts[i][0] - x.pts[i - 1][0], x.pts[i][1] - x.pts[i - 1][1]); if (x.type === 'LWPOLYLINE' && (x[70] & 1) && x.pts.length > 2) len += Math.hypot(x.pts[0][0] - x.pts[x.pts.length - 1][0], x.pts[0][1] - x.pts[x.pts.length - 1][1]); }
        if (!(len > 0) || APART.includes(r) || /(^|[^a-z])(dim|m[åa]tt)/i.test(x.layer)) continue;
        const w = width(x); if (w === null) continue; widths++; const key = w + '|' + colour(x); add(/** @type {any} */ (c.pens.get('all')), key, len);
        if (main.includes(r)) add(/** @type {any} */ (c.pens.get('cut')), key, len); else if (OPEN.includes(r)) add(/** @type {any} */ (c.pens.get('open')), key, len); else if (walls) add(/** @type {any} */ (c.pens.get('seen')), key, len);
      }
      if (!widths) notes.push(say('note.nopens'));
      // The walls' own hatching, by its layer or by the word for a wall in the name of a layer for hatchings; else the one there is most of.
      const wallish = hatches.filter((x) => main.includes(role(x.layer)) || main.includes(parts.guess(String(x.layer).replace(/hatch|patt(ern)?|skraff\w*/gi, ''), false))); const used = wallish.length ? wallish : hatches; if (!wallish.length && hatches.length) notes.push(say('note.hatch'));
      const kinds = new Map(); const sample = new Map();
      for (const x of used) { const gap = x.offs.length ? Math.abs(x.offs[0][0] * Math.sin((x.angles[0] * Math.PI) / 180) - x.offs[0][1] * Math.cos((x.angles[0] * Math.PI) / 180)) : 0; const key = x.solid ? 'solid|' + colour(x) : [Array.from(new Set(x.angles.map((/** @type {number} */ a) => ((Math.round(a) % 180) + 180) % 180))).slice(0, 2).join(','), round(gap, 1000)].join('|'); add(kinds, key, 1); sample.set(key, { x, gap }); }
      const best = most(kinds);
      if (best) {
        const { x, gap } = sample.get(best.key); if (x.solid) c.fills.set(colour(x) || 'ink', 1);
        else if (k && gap > 0) { c.hatching = { angles: x.angles.slice(0, 2).map((/** @type {number} */ a) => ((Math.round(a) % 180) + 180) % 180), spacing: Math.max(0.3, Math.min(20, round(gap * k))) }; const w = width(x); c.hatchPen = `${w === null ? '' : w}|${colour(x)}`; }
      }
      const look = lookFrom(c, notes); if (best && !look.fillColor && !look.ink && !colour(sample.get(best.key).x)) notes.push(say('note.colours'));
      if (!k) notes.push(say('note.scale'));
      // The texts of the drawing are as large as the building; those on a layout are in paper's millimetres already.
      const letters = objects.filter((x) => (x.type === 'TEXT' || x.type === 'MTEXT') && x[40] > 0 && x.text && (x[67] || k)).map((x) => {
        const style = styles.get(String(x.style || 'STANDARD').toUpperCase()) || {}; const wide = (x.type === 'TEXT' ? x[41] : undefined) || style[41] || 1; const name = String(style.face || style.font || '').replace(/^.*[\\/]/, '').replace(/\.(shx|ttf|otf|ttc)$/i, '');
        // A height in a DXF is the capitals' own already.
        return { mm: (x[40] * (x[67] ? 1 : Number(k))) / CAP, text: String(x.text).replace(/\\[A-Za-z][^;]*;|[{}]/g, '') || ' ', font: name, wide, slant: Math.abs((x.type === 'TEXT' ? x[51] : 0) || style[50] || 0) > 5 };
      });
      return { look, ...lettersInto(letters, look, notes), sure: walls, notes };
    }

    /**
     * The look of the drawing in an underlay. `text` is the height of its capitals in mm on paper, `font` its typeface's name, `sure` whether what is a wall comes from the
     * layers' names, `notes` what was assumed, left out or cannot be had. @param {any} item an underlay's item (data/underlays) @param {{scale?: number|null, signal?: AbortSignal}} [o] the scale a DXF is to be printed in
     * @returns {Promise<{from: string, look: any, text: number|null, font: string|null, sure: boolean, notes: string[]}>}
     */
    async function read(item, o = {}) {
      if (item.kind === 'image') throw new Error(say('err.scan'));
      const ds = await D.require('data/datasets').get(item.dataset); const name = ds ? ds.name : ''; let got;
      if (item.kind === 'dxf') {
        const file = await model.original(item.dataset); if (!file || !file.bytes) throw new Error(i18n.t('model.err.nofile'));
        got = await ofDxf(item, await D.ensure(['dxf'], () => D.require('data/dxf-file').decode(file.bytes)), o.scale || null);
      } else {
        const page = await reading.read(item, { signal: o.signal, look: true }); if (!page.look) throw new Error(say('err.scan')); got = await ofPage(item, page);
      }
      return Object.assign({ from: name }, got, { look: drawings.lookOf(Object.assign({}, got.look, { from: name })) });
    }
    return { read, scan, hatchingOf };
  });
})();
