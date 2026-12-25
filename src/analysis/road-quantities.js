// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The quantities of a road's layers, earthworks and kerbs per stretch of its line, per road part and per layer (P-1943). An object's
 * volume and area are the file's (its quantity sets), else those measured on its shape; the shape says how they are shared between the
 * stretches, so that the stretches of an object always add up to the whole of it. The distance is the line's in plan and not the
 * chord's: each corner of the shape has its place along the line (data/line-place).
 *
 * How a body is parted: its triangles are cut in plan where they pass from one stretch to the next, and each piece gives the volume
 * under it, up less down. The upright faces and the cuts themselves give nothing, so that no caps are needed. An object that has no
 * closed shape, no line beside it or lies where a bend makes its place ambiguous is told whole and marked (`why`). A stretch is no
 * place in IFC to write a quantity at: the table is the answer, and the model is not changed.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/road-quantities', ['data/datasets', 'data/road-reading', 'data/line-place', 'data/alignment', 'analysis/element-quantities', 'viz/model-draw', 'platform/turns', 'ui/i18n'], (datasets, reading, linePlace, alignment, quantities, draw, turns, i18n) => {
    const { t } = i18n;
    /** What a road is made of. */
    const CLASSES = ['IfcCourse', 'IfcPavement', 'IfcEarthworksCut', 'IfcEarthworksFill', 'IfcEarthworksElement', 'IfcReinforcedSoil', 'IfcKerb'];
    /** The lengths of the stretches offered (m); 0 for one row a road part. */
    const STEPS = [20, 50, 100, 0];
    /** What the objects of a stretch are told apart by, beside their class and road part. */
    const BY = ['namn', 'typnamn', 'material'];
    /** A volume of the file is told when it is off from the shape's by more than this share: a curve's triangles miss less. */
    const OFF = 0.02;
    /** The volumes a set may state, the one in the ground first: the loose one is what is driven, and has a column of its own. */
    const VOLUMES = ['NetVolume', 'UndisturbedVolume', 'CompactedVolume', 'Volume', 'GrossVolume'];

    /** A layer's end stands square to a line that slopes, so its underside goes a little past the line's end: within this (m) it ends there. */
    const END = 0.05;
    /** The distance along a line of a point, also past its ends, where the line goes on straight. @param {any} line @param {number[]} p @returns {number} */
    function along(line, p) {
      const at = linePlace.placeOf(line, p); if (at) return at.distance;
      const ends = [line.at(0), line.at(line.length)].map((q, i) => { const m = line.frame; const v = [Math.cos(q.heading), Math.sin(q.heading)]; const x = m ? [m.x[0] * v[0] + m.y[0] * v[1], m.x[1] * v[0] + m.y[1] * v[1]] : v; return { s: (i ? line.length : 0) + (p[0] - q.x) * x[0] + (p[1] - q.y) * x[1], how: Math.hypot(p[0] - q.x, p[1] - q.y) }; });
      const s = ends[0].how <= ends[1].how ? Math.min(0, ends[0].s) : Math.max(line.length, ends[1].s);
      return s < 0 && s > -END ? 0 : s > line.length && s < line.length + END ? line.length : s;
    }

    /**
     * A body parted along a line. Pure. @param {number[][]} corners of its triangles, three and three, in the model's coordinates @param {(p: number[]) => number} at a corner's distance along the line
     * @param {(s: number) => number} binOf the stretch a distance lies in @param {(k: number) => number} startOf where a stretch begins
     * @returns {{why: ''|'open'|'bend', volume: number, area: number, parts: Map<number, {volume: number, area: number, length: number}>}} area: seen from above
     */
    function part(corners, at, binOf, startOf) {
      const raw = /** @type {Map<number, {net: number, up: number, down: number, from: number, to: number}>} */ (new Map()); const known = new Map(); let why = /** @type {''|'open'|'bend'} */ ('');
      const distance = (/** @type {number[]} */ p) => { const key = p.join(); let s = known.get(key); if (s === undefined) { s = at(p); known.set(key, s); } return s; };
      const o = corners[0] || [0, 0, 0]; let low = Infinity; for (const p of corners) low = Math.min(low, p[2]);
      /** The part of a polygon on one side of a distance. @param {number[][]} poly x, y, z, s @param {number} limit @param {1|-1} way */
      const cut = (poly, limit, way) => { const out = /** @type {number[][]} */ ([]); poly.forEach((a, i) => { const b = poly[(i + 1) % poly.length]; const da = (a[3] - limit) * way; const db = (b[3] - limit) * way; if (da >= 0) out.push(a); if ((da > 0 && db < 0) || (da < 0 && db > 0)) { const u = da / (da - db); out.push(a.map((v, k) => v + (b[k] - v) * u)); } }); return out; };
      let flat = 0; let all = 0;
      for (let i = 0; i + 2 < corners.length; i += 3) {
        const poly = [0, 1, 2].map((k) => { const p = corners[i + k]; return [p[0] - o[0], p[1] - o[1], p[2] - low, distance(p)]; }); const s = poly.map((p) => p[3]); const [from, to] = [Math.min(...s), Math.max(...s)];
        const reach = Math.max(...poly.map((p, k) => { const q = poly[(k + 1) % 3]; return Math.hypot(p[0] - q[0], p[1] - q[1]); })); if (to - from > 3 * reach + 1) why = 'bend';
        const last = binOf(Math.max(from, to - 1e-9));
        for (let k = binOf(from); k <= last; k++) {
          let piece = poly; if (from < startOf(k)) piece = cut(piece, startOf(k), 1); if (to > startOf(k + 1)) piece = cut(piece, startOf(k + 1), -1); if (piece.length < 3) continue;
          const r = raw.get(k) || { net: 0, up: 0, down: 0, from: Infinity, to: -Infinity }; raw.set(k, r);
          for (const p of piece) { r.from = Math.min(r.from, p[3]); r.to = Math.max(r.to, p[3]); }
          for (let j = 1; j + 1 < piece.length; j++) {
            const [a, b, c] = [piece[0], piece[j], piece[j + 1]]; const area = ((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) / 2; r.net += area * (a[2] + b[2] + c[2]) / 3; if (area > 0) r.up += area; else r.down -= area; flat += area; all += Math.abs(area);
          }
        }
      }
      let volume = 0; for (const r of raw.values()) volume += r.net; const sign = volume < 0 ? -1 : 1; const parts = new Map(); let area = 0;
      for (const [k, r] of Array.from(raw).sort((a, b) => a[0] - b[0])) { const top = sign > 0 ? r.up : r.down; area += top; if (r.to - r.from > 1e-6 || raw.size === 1) parts.set(k, { volume: r.net * sign, area: top, length: Math.max(0, r.to - r.from) }); }
      volume *= sign;
      if (!why && (!(volume > 1e-9) || Math.abs(flat) > 1e-3 * all || Array.from(parts.values()).some((x) => x.volume < -1e-6 * volume))) why = 'open';
      return { why, volume, area, parts };
    }

    /** The stretches of a line: whole ones by its stations where they only rise, else by the distance. @param {any} line @param {number} step */
    function stretches(line, step) {
      const first = line.station(0); const even = Math.abs(line.station(line.length) - first - line.length) < 1e-6; const shift = even ? ((first % step) + step) % step : 0; const last = Math.floor((line.length + shift - 1e-6) / step);
      const startOf = (/** @type {number} */ k) => (k <= 0 ? (k < 0 ? -Infinity : 0) : k > last ? (k === last + 1 ? line.length : Infinity) : k * step - shift);
      const binOf = (/** @type {number} */ s) => (s < -1e-6 ? -1 : s >= line.length - 1e-9 ? (s > line.length + 1e-6 ? last + 1 : last) : Math.max(0, Math.min(last, Math.floor((s + shift) / step + 1e-12))));
      return { startOf, binOf, last };
    }
    /** An element's triangles as corners in the model's coordinates. @param {any} meshes @param {number} id @param {(x: number, y: number, z: number) => number[]} toModel @returns {number[][]} */
    function cornersOf(meshes, id, toModel) {
      const list = meshes.byElement.get(id) || []; const out = []; const seen = new Map();
      for (let i = 0; i < list.length; i += 3) {
        const b = meshes.batches[list[i]]; if (!b || b.points || !b.index) continue;
        for (let k = list[i + 1]; k < list[i + 1] + list[i + 2]; k++) { const key = list[i] + ':' + b.index[k]; let p = seen.get(key); if (!p) { const v = b.index[k] * 3; p = toModel(b.positions[v], b.positions[v + 1], b.positions[v + 2]); seen.set(key, p); } out.push(p); }
      }
      return out;
    }

    /**
     * @param {string} id a model's @param {{step: number, by?: string, geometry?: boolean, onProgress?: (n: number) => void}} o step: a stretch's length, 0 for the road parts; by: one of BY; geometry: the shape's measures also where the file has its own
     * @returns {Promise<{columns: any[], rows: any[][], items: any[], differs: any[], wholes: any[], measured: number, skipped: number, objects: number}>}
     */
    async function run(id, o) {
      const by = o.by && BY.includes(o.by) ? o.by : 'namn'; const { engine } = await datasets.ensureOpen(id); const ask = async (/** @type {string} */ sql) => { const r = await engine.exec(sql); return r[0] ? r[0].values : []; };
      const named = CLASSES.map((c) => `'${c.toUpperCase()}'`).join(', '); const list = (await ask(`select id, typ, namn, typnamn, material from data where upper(typ) in (${named}) order by id`)).map((/** @type {any[]} */ r) => ({ id: Number(r[0]), cls: String(r[1]), namn: String(r[2] || ''), typnamn: String(r[3] || ''), material: String(r[4] || '') }));
      // What is put together of parts that are counted themselves is not counted once more.
      const whole = new Map(); for (const [text] of await ask("select attribut from _entities where upper(typ) = 'IFCRELAGGREGATES'")) { const m = /#(\d+)\s*,\s*\(([^()]*)\)\s*\)?\s*$/.exec(String(text)); if (m) for (const x of m[2].match(/\d+/g) || []) whole.set(Number(x), Number(m[1])); }
      const own = new Set(list.map((/** @type {any} */ x) => x.id)); const doubled = new Set(); for (const x of list) if (own.has(whole.get(x.id))) doubled.add(whole.get(x.id)); const items = list.filter((/** @type {any} */ x) => !doubled.has(x.id));
      const src = await reading.sourceOf(id); const lines = (await reading.linesOf(src)).filter((x) => x.line); const parts = await reading.partsOf(src); const partBy = new Map(); for (const p of parts) for (const e of p.elements) partBy.set(e, p.name || '#' + p.id);
      const partOf = (/** @type {number} */ x) => { let at = /** @type {number|undefined} */ (x); for (let n = 0; at !== undefined && n < 32; n++) { if (partBy.has(at)) return partBy.get(at); at = whole.get(at); } return ''; };
      const ids = items.map((/** @type {any} */ x) => x.id); const file = await quantities.fromFile(id, ids); const said = new Map(); if (ids.length) for (const [e, name, v] of await ask(`select id, namn, varde from _quantities where slag = 'volym' and id in (${ids.join(',')})`)) { const s = said.get(Number(e)) || {}; s[String(name)] = Number(v); said.set(Number(e), s); }
      const meshes = await draw.meshesOf(id); const toModel = draw.toModel(meshes.coordination); const places = await reading.placesOf(src, meshes, ids); const cuts = new Map(); const pace = turns.pace(); let done = 0;
      const groups = new Map(); const differs = []; const wholes = []; let measured = 0; let skipped = 0;
      for (const x of items) {
        if (pace.due()) { await pace.rest(); if (o.onProgress) o.onProgress(done / items.length); } done++;
        const f = file.get(x.id) || /** @type {any} */ ({}); const s = said.get(x.id) || {}; const name = VOLUMES.find((k) => typeof s[k] === 'number' && s[k] > 0); const place = places.get(x.id); const line = place && place.item ? place.item : null; const corners = cornersOf(meshes, x.id, toModel);
        let cut = /** @type {any} */ (null); let at = /** @type {any} */ (null);
        if (line && o.step) { at = cuts.get(line.id) || stretches(line.line, o.step); cuts.set(line.id, at); }
        if (corners.length) cut = part(corners, line ? (p) => along(line.line, p) : () => 0, at ? at.binOf : () => 0, at ? at.startOf : (k) => (k <= 0 ? -Infinity : Infinity));
        const shaped = !!cut && cut.why !== 'open'; const stated = name ? s[name] : null; const useFile = stated !== null && !(o.geometry && shaped); const volume = useFile ? stated : shaped ? cut.volume : null; const area = typeof f.area === 'number' && !(o.geometry && shaped) ? f.area : shaped ? cut.area : null;
        if (volume === null && area === null && x.cls.toUpperCase() !== 'IFCKERB') { skipped++; continue; }
        if (!useFile && volume !== null) measured++;
        if (stated !== null && shaped && Math.abs(stated - cut.volume) > OFF * cut.volume) differs.push({ id: x.id, name: x.namn || x.cls, quantity: name, file: stated, shape: cut.volume });
        const why = !o.step ? '' : !line ? 'line' : !cut ? 'form' : cut.why; if (why) wholes.push({ id: x.id, name: x.namn || x.cls, why });
        const kerb = x.cls.toUpperCase() === 'IFCKERB'; const pieces = why || !cut ? [[null, { volume: 1, area: 1, length: cut && !cut.why ? Array.from(cut.parts.values()).reduce((a, y) => a + /** @type {any} */ (y).length, 0) : null }]] : Array.from(cut.parts);
        const sum = (/** @type {string} */ k) => pieces.reduce((/** @type {number} */ a, /** @type {any} */ y) => a + (y[1][k] || 0), 0); const total = { volume: sum('volume'), area: sum('area') };
        // Kerbs lie on both sides and one after the other, so their lengths add up; a layer's is how much of the stretch it covers.
        for (const [k, y] of /** @type {any[]} */ (pieces)) {
          const bySize = (/** @type {'volume'|'area'} */ what) => (pieces.length === 1 ? 1 : total[what] > 0 ? y[what] / total[what] : 0); const outside = k !== null && at && (k < 0 || k > at.last); const stretch = k === null || !o.step ? null : outside ? 'outside' : k; const source = volume === null ? '' : useFile ? 'file' : 'shape';
          const key = JSON.stringify([line ? line.id : 0, stretch, why, partOf(x.id), x.cls, x[by], source ? (useFile ? name : '') : '']); let g = groups.get(key);
          if (!g) { g = { line: line ? line.name : '', order: line ? line.id : Infinity, stretch, from: typeof stretch === 'number' ? line.line.station(at.startOf(k)) : null, to: typeof stretch === 'number' ? line.line.station(at.startOf(k + 1)) : null, why, part: partOf(x.id), cls: x.cls, group: x[by], n: 0, volume: null, loose: null, area: null, weight: null, length: null, source, quantity: useFile ? name : '' }; groups.set(key, g); }
          const add = (/** @type {string} */ to, /** @type {number|null|undefined} */ v, /** @type {number} */ share) => { if (typeof v === 'number') g[to] = (g[to] || 0) + v * share; }; const share = bySize('volume') || (total.volume > 0 ? 0 : bySize('area'));
          g.n++; add('volume', volume, share); add('loose', s.LooseVolume, share); add('area', area, bySize('area') || (total.area > 0 ? 0 : share)); add('weight', f.vikt, share); if (y.length !== null && (kerb || o.step)) g.length = kerb ? (g.length || 0) + y.length : Math.max(g.length || 0, y.length);
        }
      }
      const rank = (/** @type {any} */ g) => (g.stretch === null ? 2e9 : g.stretch === 'outside' ? 1e9 : g.stretch); const rows = Array.from(groups.values()).sort((a, b) => (a.order === b.order ? 0 : a.order - b.order) || rank(a) - rank(b) || CLASSES.indexOf(a.cls) - CLASSES.indexOf(b.cls) || String(a.group).localeCompare(String(b.group)) || String(a.part).localeCompare(String(b.part)));
      return Object.assign(tableOf(rows, o.step, by), { items: rows, differs, wholes, measured, skipped, objects: items.length });
    }
    const station = (/** @type {number} */ v) => alignment.stationText(v, (/** @type {number} */ x) => i18n.formatNumber(x, { maximumFractionDigits: 3, useGrouping: false }));
    /** The groups as a table. @param {any[]} groups @param {number} step @param {string} by */
    function tableOf(groups, step, by) {
      const round = (/** @type {number|null} */ v) => (v === null ? null : Math.round(v * 1e6) / 1e6); const col = (/** @type {string} */ name, type = 'text') => ({ name, type, label: t('road.qty.col.' + name) });
      const columns = [col('linje'), ...(step ? [col('fran'), col('till')] : []), col('vagdel'), { name: 'typ', type: 'text', label: t('model.col.typ') }, { name: by, type: 'text', label: t('model.col.' + by) }, { name: 'antal', type: 'integer', label: t('model.col.antal') },
        col('langd', 'number'), col('area', 'number'), col('volym', 'number'), col('losvolym', 'number'), col('vikt', 'number'), col('kalla'), ...(step ? [col('anm')] : [])];
      const rows = groups.map((g) => [g.line, ...(step ? [g.from === null ? '' : station(g.from), g.to === null ? '' : station(g.to)] : []), g.part, g.cls, g.group, g.n, round(g.length), round(g.area), round(g.volume), round(g.loose), round(g.weight), g.source === 'file' ? t('road.qty.file', { name: g.quantity }) : g.source ? t('road.qty.shape') : '', ...(step ? [g.stretch === 'outside' ? t('road.qty.outside') : g.why ? t('road.qty.why.' + g.why) : ''] : [])]);
      return { columns, rows };
    }
    return { CLASSES, STEPS, BY, OFF, along, part, stretches, run };
  });
})();
