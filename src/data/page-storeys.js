// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A storey per page of a PDF with the plans of a building (P-1834): what each page says it shows, read from its own texts, and what the
 * pages chosen become (the storeys to make and the underlays to lay). Pure: the pages' texts go in, proposals come out, and a person
 * takes or changes them (ui/bearbeta/page-storeys). The texts are data: they name a storey and a scale, and nothing else.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/page-storeys', ['data/pdf-lines', 'data/underlays'], (pdfLines, underlays) => {
    /** Metres between two storeys when nothing says another height, and the most pages offered at once. */
    const HEIGHT = 3; const MOST = 60;
    const OTHER = /situationsplan|site ?plan|sektion|section|(?<!ab)schnitt|snitt|leikkaus|snið|fasad|facade|façade|elevation|ansicht|julkisivu|útlit|oppriss|opriss|detalj|detail|förteckning|schedule|takplan|roof ?plan|lageplan|fassade|dachaufsicht|dachdraufsicht|raumliste/i;
    const ROOF = /takplan|roof ?plan|dachaufsicht|dachdraufsicht|tagplan/i;
    /** What a page calls a storey, with its rank from the lowest up; `n` takes the number said, `b` counts it down from the ground. German abbreviations are read in capitals only, and not where UG and KG are a company's. */
    const NAMES = [
      [/(?<![\p{L}\d:.,])\d{1,2}\.?\s*(?:UG|Untergescho(?:ss|ß)|UNTERGESCHOSS)(?!\p{L}|\s*\(haft)/u, 'b'],
      [/(?<![\p{L}\d:.,])\d{1,2}\.?\s*(?:OG|Obergescho(?:ss|ß)|OBERGESCHOSS)(?!\p{L})/u, 'n'],
      [/(?<!\p{L})(?:keller|untergescho|tiefgescho)\p{L}*/iu, -2],
      [/(?<![\p{L}\d])UG(?!\p{L}|\s*\(haft)|(?<=(?:[Gg]rundriss|GRUNDRISS)\s+)KG(?!\p{L})/u, -2],
      [/(?<![\p{L}\d])EG(?!\p{L})/u, 0.5], [/(?<!\p{L})(?:erdgescho|parterre)\p{L}*/iu, 0.5], [/(?<![\p{L}\d])OG(?!\p{L}|\s*\d)|(?<!\p{L})(?:Obergescho(?:ss|ß)|OBERGESCHOSS)(?!\p{L}|\s*\d)/u, 1],
      [/(?<!\p{L})staffelgescho\p{L}*/iu, 999], [/(?<![\p{L}\d])DG(?!\p{L})/u, 1000], [/(?<!\p{L})(?:dachgescho|dachboden|spitzboden)\p{L}*/iu, 1000],
      [/(?<![\p{L}\d])(?:källar|kjeller|kælder|kellari)\p{L}*|(?<![\p{L}\d])basement(?!\p{L})/iu, -2],
      [/(?<![\p{L}\d])(?:suterräng|souterräng|sous-?sol|underetasje|underetage)\p{L}*/iu, -1],
      [/(?<![\p{L}\d])(?:botten|entré)(?:plan|våning)\p{L}*|(?<![\p{L}\d])ground ?floor|(?<![\p{L}\d])stue(?:etage|plan)/iu, 0.5],
      [/(?<![\p{L}\d])(?:vinds?(?:plan|våning)?|loft(?:s?plan|setasje)?|attic|ullakko)(?!\p{L})/iu, 1000],
      [/(?<![\p{L}\d])(?:plan|våning|vån\.?|etasje|etage|floor|level|store?y|kerros|hæð|geschoss|geschoß|stockwerk|ebene|OG|obergeschoss|obergeschoß)\s*[-–−]?\d{1,2}(?![\d:.,]*\d)/iu, 'n'],
      [/(?<![\d:.,])\d{1,2}(?:\.|:a|:e|st|nd|rd|th)?\s*(?:våning(?:en)?|etasje|etage|floor|kerros|hæð|stock|stockwerk|geschoss|geschoß)(?!\p{L})/iu, 'n'],
    ];
    const plain = (s) => String(s === null || s === undefined ? '' : s).toLowerCase().replace(/\s+/g, ' ').trim();
    /** The texts that name a name as a word of its own: "Plan 1" is not said by "Plan 10". */
    function says(text, name) {
      const s = plain(text); const want = plain(name);
      for (let i = s.indexOf(want); want && i >= 0; i = s.indexOf(want, i + 1)) if (!/[\p{L}\p{N}]/u.test(s[i - 1] || '') && !/[\p{L}\p{N}]/u.test(s[i + want.length] || '')) return true;
      return false;
    }
    const nice = (s) => { const x = s.replace(/\s+/g, ' ').trim(); return /(?<!\p{L})(?:EG|OG|UG|DG|KG)(?!\p{L})/u.test(x) ? x : (x === x.toUpperCase() ? x.toLowerCase() : x).replace(/^\p{L}/u, (c) => c.toUpperCase()); };
    /**
     * What a page says it shows: the storey its tallest such text names, whether it is something else than a plan, and its scale.
     * @param {Array<{text: string, h: number}>} texts @param {number[]} size points @param {string[]} [known] the model's storeys' names
     * @returns {{name: string, rank: number|null, other: boolean, scale: number|null}}
     */
    function pageOf(texts, size, known = []) {
      const list = (texts || []).filter((x) => x && x.text && x.text.length <= 200).slice().sort((a, b) => b.h - a.h);
      let name = ''; let rank = /** @type {number|null} */ (null); let height = 0; let other = 0;
      for (const x of list) {
        const own = known.filter((k) => says(x.text, k)).sort((a, b) => b.length - a.length)[0];
        // A roof plan is a storey's when the model has the roof as one.
        if (!other && OTHER.test(x.text) && !(own && ROOF.test(x.text))) other = x.h;
        if (name) continue;
        const hit = NAMES.map(([re, r]) => { const m = /** @type {RegExp} */ (re).exec(x.text); const said = () => Number(/** @type {any} */ (/[-–−]?\d+/.exec(/** @type {any} */ (m)[0]))[0].replace(/[–−]/, '-')); return m ? { text: m[0], rank: r === 'n' ? said() : r === 'b' ? -1 - said() : Number(r) } : null; }).find(Boolean);
        if (!own && !hit) continue;
        name = own || nice(/** @type {any} */ (hit).text); rank = hit ? hit.rank : null; height = x.h;
      }
      return { name, rank, other: other > 0 && other >= height, scale: pdfLines.scaleOf(list.map((x) => x.text), size).own };
    }
    const metre = (v) => Math.round(v * 1000) / 1000;
    /**
     * The pages as rows to choose from: the name each gives, for a page that gives none the model's next storey from the ground up that
     * no other page names, else the next free number, its level (the model's, when the storey is there;
     * else HEIGHT from the one below, the lowest at 0 and a basement under it, but never on a storey the model has: with no page that is
     * one of those the new ones begin above the highest, basements under the lowest), and off for a page of something else than a plan.
     * @param {Array<{name: string, rank: number|null, other: boolean, scale: number|null}>} pages in the file's order @param {Array<{name: string, elevation: number|null}>} storeys the model's
     * @param {(n: number) => string} nameOf the name of a storey nothing names
     * @returns {Array<{page: number, on: boolean, name: string, elevation: number, scale: number|null, at?: {page: number, part?: number}, half?: boolean, box?: number[]}>} page: the row's number; at, half and box as
     *   the page came with them: the document's page and which of its drawings, whether it is a part of a storey divided on several, and where on the page it lies
     */
    function propose(pages, storeys, nameOf) {
      const known = new Map((storeys || []).filter((x) => x.name).map((x) => [plain(x.name), x])); const taken = new Set();
      const rows = pages.map((p, i) => {
        const twin = p.name && !p.half && taken.has(plain(p.name)); if (p.name && !p.other) taken.add(plain(p.name));
        return { page: i + 1, on: !p.other && !twin, name: p.name, elevation: NaN, scale: p.scale, rank: p.rank };
      });
      const levels = (storeys || []).filter((x) => x.name && x.elevation !== null && Number.isFinite(Number(x.elevation))).map((x) => ({ name: x.name, z: Number(x.elevation) })).sort((a, b) => a.z - b.z);
      // A page that says nothing is a storey the model has, before it is a new one (G698).
      const spare = levels.filter((x) => x.z > -1 && !taken.has(plain(x.name)));
      for (const r of rows) if (r.on && !r.name && spare.length) { const own = /** @type {any} */ (spare.shift()); r.name = own.name; r.rank = 0.9 + 0.0001 * levels.indexOf(own); taken.add(plain(own.name)); }
      let n = 1;
      for (const r of rows) if (!r.name) { while (taken.has(plain(nameOf(n))) || known.has(plain(nameOf(n)))) n++; r.name = nameOf(n); r.rank = n; taken.add(plain(r.name)); }
      const levelOf = (r) => { const k = known.get(plain(r.name)); return k && Number.isFinite(Number(k.elevation)) && k.elevation !== null ? Number(k.elevation) : NaN; };
      const order = rows.filter((r) => r.on).map((r, i) => ({ r, k: r.rank === null ? 500 + i : r.rank })).sort((a, b) => a.k - b.k).map((x) => x.r);
      order.forEach((r) => { r.elevation = levelOf(r); });
      let anchor = order.findIndex((r) => Number.isFinite(r.elevation));
      if (anchor < 0 && order.length) { anchor = Math.max(0, order.findIndex((r) => r.rank === null || r.rank >= 0)); order[anchor].elevation = !levels.length ? 0 : metre((order[anchor].rank ?? 0) >= 0 ? levels[levels.length - 1].z + HEIGHT : levels[0].z - HEIGHT); }
      /** The level a storey's height from another, past the model's storeys that stand there. @param {number} from @param {number} step */
      const next = (from, step) => { let z = metre(from + step); for (let hit; (hit = levels.find((x) => Math.abs(x.z - z) < 0.5)); ) z = metre(hit.z + step); return z; };
      /** The other half of a storey divided on several pages has its level already. */
      const twin = (r) => { const x = order.find((y) => y !== r && plain(y.name) === plain(r.name) && Number.isFinite(y.elevation)); return x ? x.elevation : NaN; };
      for (let i = anchor + 1; i < order.length; i++) if (!Number.isFinite(order[i].elevation)) { const own = twin(order[i]); order[i].elevation = Number.isFinite(own) ? own : next(order[i - 1].elevation, HEIGHT); }
      for (let i = anchor - 1; i >= 0; i--) { const own = twin(order[i]); order[i].elevation = Number.isFinite(own) ? own : next(order[i + 1].elevation, -HEIGHT); }
      return rows.map((r, i) => Object.assign({ page: r.page, on: r.on, name: r.name, elevation: Number.isFinite(r.elevation) ? r.elevation : 0, scale: r.scale }, pages[i].at ? { at: pages[i].at } : {}, pages[i].half ? { half: true } : {}, pages[i].box ? { box: pages[i].box } : {}));
    }
    /** What is wrong with the rows chosen, as a key of the texts and what it is about; null when nothing is. @param {any[]} rows @param {number} scale */
    function wrong(rows, scale) {
      const on = rows.filter((r) => r.on); const seen = new Map();
      if (!on.length) return { key: 'none', page: 0 };
      if (!(scale > 0)) return { key: 'scale', page: 0 };
      for (const r of on) {
        if (!plain(r.name)) return { key: 'name', page: r.page };
        if (seen.has(plain(r.name)) && !(r.half && seen.get(plain(r.name)))) return { key: 'twin', page: r.page, name: r.name.trim() };
        if (!Number.isFinite(r.elevation)) return { key: 'level', page: r.page };
        seen.set(plain(r.name), !!r.half);
      }
      return null;
    }
    /** What stands in the ring at the end of a grid line, and how large the ring is on paper, in points. */
    const TAG = /^(?:[A-ZÅÄÖÆØ]{1,2}['.]?\d{0,2}|\d{1,3}(?:[.'][0-9A-Z]{0,2}|[A-Z])?)$/i; const RING = [4, 45];
    /** How well the grid lines of two pages must agree, in metres, and how many they must share, so that one of them tells whether the others are right. */
    const AGREE = 0.1; const SHARED = 3;
    /**
     * The grid lines a page's drawing names: a ring with a letter or a number in it, and a line that goes straight out from it. A name
     * that stands on two different lines is no name. @param {{items: any[]}} drawing data/pdf-lines `read` @param {number} [paper] the drawing's units per point of paper, for one in natural size
     * @returns {Array<{tag: string, u: number[], c: number[]}>} the line's direction and a point on it, in points
     */
    function gridOf(drawing, paper = 1) {
      const texts = []; const segs = []; const rings = [];
      for (const x of (drawing && drawing.items) || []) {
        if (x.kind === 'text') { const tag = String(x.text || '').trim(); if (TAG.test(tag)) texts.push({ tag: tag.toUpperCase(), c: x.c }); } else if (x.kind === 'circle') { if (x.r >= RING[0] * paper && x.r <= RING[1] * paper) rings.push(x); } else if (x.kind === 'path') for (let i = 0; i + 1 < x.pts.length; i++) segs.push([x.pts[i], x.pts[i + 1]]);
      }
      const found = new Map();
      for (const x of texts) {
        const ring = rings.filter((r) => Math.hypot(r.c[0] - x.c[0], r.c[1] - x.c[1]) < 0.6 * r.r).sort((a, b) => a.r - b.r)[0]; if (!ring) continue;
        for (const s of segs) for (const [a, b] of [s, [s[1], s[0]]]) {
          const l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l < ring.r) continue;
          const u = [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; const w = [a[0] - ring.c[0], a[1] - ring.c[1]];
          const out = w[0] * u[0] + w[1] * u[1]; if (out < 0.8 * ring.r || out > 1.6 * ring.r || Math.abs(w[0] * u[1] - w[1] * u[0]) > 0.15 * ring.r) continue;
          // One way for every line, whichever end the ring is at.
          const way = u[0] < -1e-6 || (Math.abs(u[0]) <= 1e-6 && u[1] < 0) ? [-u[0], -u[1]] : u;
          if (!found.has(x.tag)) found.set(x.tag, []); found.get(x.tag).push({ tag: x.tag, u: way, c: a.slice(), l });
        }
      }
      const one = (list) => list.every((x) => Math.abs(x.u[0] * list[0].u[1] - x.u[1] * list[0].u[0]) < 0.01 && Math.abs((x.c[0] - list[0].c[0]) * x.u[1] - (x.c[1] - list[0].c[1]) * x.u[0]) < 3 * paper);
      // The longest piece tells the direction best.
      return Array.from(found.values()).filter(one).map((list) => list.sort((a, b) => b.l - a.l)[0]).map(({ tag, u, c }) => ({ tag, u, c }));
    }
    /** Whether enough of the texts can be names of grid lines for a picture's lines to be worth looking for. @param {any[]} texts */
    const named = (texts) => new Set((texts || []).map((x) => String(x.text || '').trim().toUpperCase()).filter((x) => TAG.test(x))).size >= SHARED;
    /** The scale a row is laid at. */
    const scaleOf = (r, o) => (!o.typed && r.scale) || o.scale;
    /** A point turned by an angle. @param {number[]} p @param {number} angle radians */
    const turned = (p, angle) => { const [c, s] = [Math.cos(angle), Math.sin(angle)]; return [c * p[0] - s * p[1], s * p[0] + c * p[1]]; };
    /** A storey's plane in the world, as data/ifc-step gives it. @param {any} plan */
    const planeOf = (plan) => { const f = plan && plan.frame; return f && Array.isArray(f.origin) ? { origin: [Number(f.origin[0]) || 0, Number(f.origin[1]) || 0], angle: Number(f.angle) || 0 } : { origin: [0, 0], angle: 0 }; };
    /** How one storey's plane lies in another's: where its origin is and how much it is turned. @param {any} from a storey of data/ifc-step's plan @param {any} to */
    function between(from, to) { const [a, b] = [planeOf(from), planeOf(to)]; return { at: turned([a.origin[0] - b.origin[0], a.origin[1] - b.origin[1]], -b.angle), angle: a.angle - b.angle }; }
    /**
     * The model's own grid lines (IfcGridAxis) in one storey's plane: the straight ones of every storey given, since a grid often stands
     * on one storey alone. A tag that stands on two different lines is no name.
     * @param {any[]} plans data/ifc-step's storeys @param {any} to the storey whose plane they are given in @returns {Array<{tag: string, u: number[], c: number[]}>} metres
     */
    function axesOf(plans, to) {
      const found = new Map();
      for (const plan of plans || []) for (const g of (plan && plan.grids) || []) {
        const tag = String(g.tag || '').trim().toUpperCase(); if (!tag || g.arc || !g.pts || g.pts.length < 2) continue;
        const way = between(plan, to); const [a, b] = [g.pts[0], g.pts[g.pts.length - 1]].map((p) => { const q = turned(p, way.angle); return [q[0] + way.at[0], q[1] + way.at[1]]; });
        const l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (!(l > 0)) continue;
        if (!found.has(tag)) found.set(tag, []); found.get(tag).push({ tag, u: [(b[0] - a[0]) / l, (b[1] - a[1]) / l], c: a });
      }
      const one = (list) => list.every((x) => Math.abs(x.u[0] * list[0].u[1] - x.u[1] * list[0].u[0]) < 0.001 && Math.abs((x.c[0] - list[0].c[0]) * list[0].u[1] - (x.c[1] - list[0].c[1]) * list[0].u[0]) < AGREE / 2);
      return Array.from(found.values()).filter(one).map((list) => list[0]);
    }
    /**
     * How a page is laid so that its grid lines come on those of the same name: its corner and its turn. Null when too few agree to tell.
     * Along its own line a grid line says nothing: each gives one equation across it, and two directions give the corner.
     * @param {any[]} grid the page's lines, in points @param {Map<string, {u: number[], c: number[]}>} laid metres @param {number} f metres per point
     * @param {boolean} loose a scanned page: a tag may be read wrong, so the line that spoils the others is let go while more than SHARED are left, and
     *   every line left must have another beside it, since the distance between the two is what tells that both are read right
     * @returns {{origin: number[], rotation: number}|null} degrees
     */
    function fit(grid, laid, f, loose) {
      const pairs = grid.flatMap((x) => { const y = laid.get(x.tag); return y ? [{ x, y, turn: Math.atan2(x.u[0] * y.u[1] - x.u[1] * y.u[0], x.u[0] * y.u[0] + x.u[1] * y.u[1]) }] : []; });
      const off = (a, b) => { const d = Math.abs(a - b) % Math.PI; return Math.min(d, Math.PI - d); };
      const alike = pairs.map((p) => pairs.filter((q) => off(p.turn, q.turn) < (loose ? 0.02 : 0.01))).sort((a, b) => b.length - a.length)[0] || [];
      if (alike.length < SHARED) return null;
      // A line has no way of its own: the turn is known but for half a turn, which the lines' order tells.
      const sum = (g) => alike.reduce((n, q) => n + g(2 * q.turn), 0); const half = Math.atan2(sum(Math.sin), sum(Math.cos)) / 2;
      const quarter = Math.round(half / (Math.PI / 2)) * Math.PI / 2; const angle = Math.abs(half - quarter) < 0.0005 ? quarter : half;
      const nowhere = { at: [0, 0], theta: 0, worst: Infinity }; const beside = (p, q) => p !== q && Math.abs(p.y.u[0] * q.y.u[1] - p.y.u[1] * q.y.u[0]) < 0.1;
      const solve = (list) => (loose && !list.every((p) => list.some((q) => beside(p, q))) ? nowhere : [angle, angle + Math.PI].flatMap((theta) => {
        let [a, b, c, p, q] = [0, 0, 0, 0, 0];
        const rows = list.map(({ x, y }) => { const n = [-y.u[1], y.u[0]]; const at = turned(x.c, theta); return { n, d: n[0] * (y.c[0] - f * at[0]) + n[1] * (y.c[1] - f * at[1]) }; });
        for (const { n, d } of rows) { a += n[0] * n[0]; b += n[0] * n[1]; c += n[1] * n[1]; p += n[0] * d; q += n[1] * d; }
        const det = a * c - b * b; if (det < 0.1) return [];
        const at = [(c * p - b * q) / det, (a * q - b * p) / det]; return [{ at, theta, worst: Math.max(...rows.map(({ n, d }) => Math.abs(n[0] * at[0] + n[1] * at[1] - d))) }];
      }).sort((a, b) => a.worst - b.worst)[0] || nowhere);
      let list = alike; let best = solve(list);
      // The one whose going leaves the others best in place: a wrong one draws the whole fit, so it need not be the furthest off itself.
      while (best.worst > AGREE && loose && list.length > SHARED + 1) [list, best] = list.map((_x, i) => { const rest = list.filter((_y, j) => j !== i); return /** @type {[any[], any]} */ ([rest, solve(rest)]); }).sort((a, b) => a[1].worst - b[1].worst)[0];
      return best.worst > AGREE ? null : { origin: best.at.map(metre), rotation: degrees(best.theta) };
    }
    /** Radians as degrees from -180 up to 180. */
    const degrees = (v) => { const x = ((v * 180 / Math.PI + 180) % 360 + 360) % 360 - 180; return Math.round(x * 1e6) / 1e6 + 0; };
    /**
     * How the pages lie so that grid lines of the same name lie on each other. With the model's own lines (`axes`) each page goes by them,
     * and one that shares too few with the model by the pages already laid; without them from the page with the most lines, whose corner is
     * given, page by page as they share names. A page whose lines do not agree, or are too few to tell, is not among them.
     * @param {Array<{page: number, on: boolean, grid?: any[], scanned?: boolean, scale: number|null}>} rows @param {{scale: number, typed: boolean, axes?: any[]}} o @param {(r: any) => number[]} cornerOf
     * @returns {Map<number, {origin: number[], rotation: number}>} page → its corner and turn in degrees; empty when no two pages meet, or none meets the model
     */
    function byGrid(rows, o, cornerOf) {
      const left = rows.filter((r) => r.on && (r.grid || []).length >= SHARED).sort((a, b) => Number(!!a.scanned) - Number(!!b.scanned) || /** @type {any[]} */ (b.grid).length - /** @type {any[]} */ (a.grid).length || a.page - b.page);
      const out = new Map(); const laid = new Map(); if (left.length < (o.axes ? 1 : 2) || left.some((r) => !(scaleOf(r, o) > 0))) return out;
      const perPoint = (r) => underlays.UNITS.pt * scaleOf(r, o); const fits = () => left.map((r) => ({ r, at: fit(/** @type {any[]} */ (r.grid), laid, perPoint(r), !!r.scanned) })).filter((x) => x.at);
      const put = (r, at) => {
        const f = perPoint(r); const turn = at.rotation * Math.PI / 180; out.set(r.page, at); left.splice(left.indexOf(r), 1);
        // A name that only a scanned page has may be read wrong, and no other page goes by it.
        if (!r.scanned || !laid.size) for (const x of r.grid) if (!laid.has(x.tag)) { const c = turned(x.c, turn); laid.set(x.tag, { u: turned(x.u, turn), c: [at.origin[0] + f * c[0], at.origin[1] + f * c[1]] }); }
      };
      // Every page that meets the model goes by the model alone, and only then do the others go by those pages.
      if (o.axes) { for (const x of o.axes) laid.set(x.tag, x); const met = fits(); if (!met.length) return out; for (const { r, at } of met) put(r, at); } else put(left[0], { origin: cornerOf(left[0]), rotation: 0 });
      for (let next = fits()[0]; next; next = fits()[0]) put(next.r, next.at);
      return o.axes || out.size > 1 ? out : new Map();
    }
    /**
     * What the rows become: the step that makes the storeys the model has not (null when it has them all), and an underlay per page, laid
     * with the same corner, the same middle or the same grid lines, so that the plans lie over each other. A page with its own scale keeps it until a person
     * types one for all. @param {any[]} rows
     * @param {{dataset: string, file: string, scale: number, typed: boolean, origin: number[], place?: 'corner'|'middle', grid?: boolean, axes?: any[], planeOf?: (name: string) => ({at: number[], angle: number}|null), size?: number[], storeys: Array<{key: string, name: string}>, building: string, keyOf: (name: string) => string}} o
     *   origin: where the corner of a page of `size` points at `scale` lies; the rows have their own `size`;
     *   grid: by the grid lines first (`byGrid`), and `place` for the pages that have none in common;
     *   axes: the model's own lines (`axesOf`), which the pages then go by; `planeOf` how the plane they are given in lies in that of the storey a page becomes
     * @returns {{step: any|null, items: any[]}}
     */
    function planOf(rows, o) {
      const known = new Map(o.storeys.map((x) => [plain(x.name), x.key])); const on = rows.filter((r) => r.on);
      /** Where a page's corner lies: with the first one's, or so that the two middles meet. */
      const at = (r, p) => (r.box ? p.map((v, q) => metre(v - underlays.UNITS.pt * scaleOf(r, o) * r.box[q])) : p); const cornerOf = (r) => at(r, o.place === 'middle' && o.size && r.size ? o.origin.map((v, q) => metre(v + underlays.UNITS.pt * (o.scale * /** @type {number[]} */ (o.size)[q] - scaleOf(r, o) * r.size[q]) / 2)) : o.origin.slice());
      const once = new Set(); const lined = o.grid ? byGrid(rows, o, cornerOf) : new Map(); const lead = o.axes ? on.find((r) => lined.has(r.page)) : null;
      /** A page without such lines beside those laid by the model: by its sheet with the first of them, and turned as that one. */
      const beside = (r) => {
        const at = lined.get(lead.page); if (o.place !== 'middle' || !r.size || !lead.size) return at;
        const d = turned([0, 1].map((q) => underlays.UNITS.pt * (scaleOf(lead, o) * lead.size[q] - scaleOf(r, o) * r.size[q]) / 2), at.rotation * Math.PI / 180); return { origin: at.origin.map((v, q) => metre(v + d[q])), rotation: at.rotation };
      };
      const placeOf = (r) => {
        const at = lined.get(r.page) || (lead ? beside(r) : { origin: cornerOf(r), rotation: 0 }); const way = lead && o.planeOf ? o.planeOf(r.name) : null; if (!way) return at;
        const p = turned(at.origin, way.angle); return { origin: [metre(p[0] + way.at[0]), metre(p[1] + way.at[1])], rotation: degrees(at.rotation * Math.PI / 180 + way.angle) };
      };
      const fresh = on.filter((r) => !known.has(plain(r.name)) && !once.has(plain(r.name)) && once.add(plain(r.name))).sort((a, b) => a.elevation - b.elevation);
      return {
        step: fresh.length ? { tool: 'create_storeys_and_grid', args: Object.assign({ storeys: fresh.map((r) => ({ name: r.name.trim(), elevation: metre(r.elevation), description: null, long_name: null })), grid: null }, o.building ? { building: o.building } : {}) } : null,
        items: on.map((r) => { const at = placeOf(r); return underlays.normalize({ dataset: o.dataset, kind: 'pdf', file: o.file, page: r.at ? r.at.page : r.page, ...(r.at && r.at.part ? { drawing: r.at.part - 1 } : {}), storey: known.get(plain(r.name)) || o.keyOf(r.name.trim()), origin: at.origin.slice(), scale: scaleOf(r, o), rotation: at.rotation, units: 'pt', opacity: 0.6, visible: true, made: once.has(plain(r.name)) }); }),
      };
    }
    /**
     * The step of planOf with what must come before it: a building of the person's own language where the model has none, for the core would
     * call it Building (P-2201). Its ref counts from the first of these steps, as the change set takes them.
     * @param {any} step @param {string} home the building's name, '' where the storeys have one to go into @returns {any[]}
     */
    const stepsFor = (step, home) => (!step ? [] : !home ? [step] : [{ tool: 'create_building', args: { name: home } }, { tool: step.tool, args: Object.assign({}, step.args, { building: 'new-1' }) }]);
    /** Whether the pages chosen are of more than one size, a couple of points apart or more. @param {Array<{on: boolean, size?: number[]}>} rows */
    function uneven(rows) {
      const on = rows.filter((r) => r.on && r.size); const first = on[0] && on[0].size;
      return !!first && on.some((r) => /** @type {number[]} */ (r.size).some((v, q) => Math.abs(v - first[q]) > 2));
    }
    /**
     * The underlays when the model's storeys have changed: one laid with a storey made for it goes when that storey is undone, and comes
     * back with it; every underlay follows a storey that only got another name. Those of the model's own storeys stay as they are.
     * @param {any[]} items @param {any[]} away those that went before @param {Array<{key: string, name: string, id?: any}>} was the storeys before @param {Array<{key: string, name: string, id?: any}>} now
     * @returns {{items: any[], away: any[], changed: boolean}}
     */
    function follow(items, away, was, now) {
      const there = new Set(now.map((x) => x.key)); const before = new Set(was.map((x) => x.key)); const ids = new Set(now.map((x) => x.id).filter((x) => x !== undefined && x !== null));
      const gone = was.filter((x) => !there.has(x.key)); const come = now.filter((x) => !before.has(x.key));
      const same = gone.length === 1 && come.length === 1 && gone[0].id !== undefined && gone[0].id === come[0].id && gone[0].name !== come[0].name;
      const lost = new Set(same ? [] : gone.filter((x) => !ids.has(x.id)).map((x) => x.key));
      const back = away.filter((x) => there.has(x.storey)); const taken = items.filter((x) => x.made && lost.has(x.storey));
      const renamed = same && items.some((x) => x.storey === gone[0].key);
      if (!renamed && !back.length && !taken.length) return { items, away, changed: false };
      if (renamed) for (const x of items) if (x.storey === gone[0].key) x.storey = come[0].key;
      return { items: items.filter((x) => !taken.includes(x)).concat(back), away: away.filter((x) => !back.includes(x)).concat(taken), changed: true };
    }
    return { HEIGHT, MOST, pageOf, propose, wrong, planOf, stepsFor, gridOf, named, axesOf, between, byGrid, uneven, follow, plain };
  });
})();
