// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The heat that a building's walls, floors and ceilings hold back (P-1719), for the cooling need of a room (analysis/cooling): the sun that
 * falls on a surface warms it, and the surface gives the heat to the room's air over the hours that follow. Counted from Fourier's law
 * alone: the build-up is cut into thin slices, each with the heat it holds and the heat that goes to the next, and one hour's sun is
 * followed until it has come back into the room, with the same day repeated (implicit time steps of ten minutes, two for what comes through a wall, whose swing longer steps would even out). No standard's table is used.
 *
 * - From the surface to the air: 3.08 W/(m²·K), a floor warmed from above 4.04 (Walton, Thermal Analysis Research Program Reference Manual,
 *   NBSIR 83-2655, 1983, of the US National Bureau of Standards, free to use). A ceiling is counted as a wall: it also gives its warmth to the
 *   other surfaces.
 * - A wall or a slab is shared by what lies on both sides: each side has half of it, counted from the room's side when the element's own
 *   layer set usage says which way its layers lie (P-1896), else from the one that holds less. A layer without its three figures, or an air gap, ends what is counted.
 *   So what is uncertain makes the peak higher, not lower.
 * - The same slices tell how the outdoor temperature comes through an outer wall or a roof (P-1811, `delayOf`), by Fourier's law again: the U-value the model says is what
 *   comes through in all, the layers how late and how evened out. What the U-value has beyond the layers with figures (the air at the two surfaces, a layer without figures)
 *   holds no heat, and is laid on the side where the swing that comes through is the larger. Past a ventilated layer nothing counts.
 * - A wall, a slab or a roof of one material without layers (P-1810) is one layer, as thick as its form: twice its volume by the area of its two large faces.
 *
 * The figures are the model's own, on IFC's places: LayerThickness of IfcMaterialLayer or the body's own, MassDensity of Pset_MaterialCommon, and
 * SpecificHeatCapacity and ThermalConductivity of Pset_MaterialThermal (IFC2X3: IfcGeneralMaterialProperties and IfcThermalMaterialProperties).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/heat-storage', ['data/datasets', 'analysis/schedule', 'data/model-basis', 'data/step-pick', 'data/ifc-step'], (datasets, schedule, basis, stepPick, ifcStep) => {
    const WALL = 3.076; const FLOOR = 4.04; const HOURS = 24; const PER = 6; const STEP = 3600 / PER; const FINE = 30; const SLICE = 0.01; const MOST_DAYS = 200;
    /** @typedef {{thickness: number, density: number|null, capacity: number|null, conductivity: number|null, vented?: boolean}} Layer in SI */
    const AT_ONCE = Array.from({ length: HOURS }, (_x, h) => (h ? 0 : 1));

    /**
     * How one hour's heat on a surface comes to the air: the share of it in that hour and in each of the 23 after it, the days laid on each other.
     * @param {Array<{c: number, r: number}>} slices from the surface: the heat each holds per m² (J/K) and what it hinders (m²·K/W) @param {number} h W/(m²·K) from the surface to the air @returns {number[]} their sum is 1
     */
    function released(slices, h) {
      const n = slices.length; if (!n || !(h > 0)) return AT_ONCE.slice();
      // From the surface to the middle of the first slice, and between the middle of one and that of the next.
      const g0 = 1 / Math.max(1e-9, slices[0].r / 2); const g = slices.slice(1).map((s, i) => 1 / Math.max(1e-9, (slices[i].r + s.r) / 2)); const out = h * g0 / (h + g0);
      const temp = new Float64Array(n); const c2 = new Float64Array(n); const d2 = new Float64Array(n); const got = Array(HOURS).fill(0); let sum = 0;
      for (let k = 0; k < MOST_DAYS * HOURS * PER; k++) {
        const q = k < PER ? 1 : 0;
        for (let i = 0; i < n; i++) {
          const left = i ? g[i - 1] : 0; const right = i < n - 1 ? g[i] : 0; const keep = slices[i].c / STEP;
          const b = keep + left + right + (i ? 0 : out); const d = keep * temp[i] + (i ? 0 : q * g0 / (h + g0)); const m = b - (i ? left * c2[i - 1] : 0);
          c2[i] = right / m; d2[i] = (d + (i ? left * d2[i - 1] : 0)) / m;
        }
        for (let i = n - 1; i >= 0; i--) temp[i] = d2[i] + (i < n - 1 ? c2[i] * temp[i + 1] : 0);
        const flow = h * (q + g0 * temp[0]) / (h + g0) / PER; got[Math.floor(k / PER) % HOURS] += flow; sum += flow;
        if ((k + 1) % (HOURS * PER) === 0 && sum > 0.999) break;
      }
      // What is left after that goes the way the rest went.
      return got.map((x) => x / sum);
    }
    /**
     * How the temperature outside in one hour comes through to a room held at one temperature: the share in that hour and in each of the 23 after it, the days laid on each other.
     * @param {Array<{c: number, r: number}>} slices from the outside @param {number} out m²·K/W before the first one @param {number} inside after the last one @returns {number[]} their sum is 1
     */
    function through(slices, out, inside) {
      const n = slices.length; if (!n) return AT_ONCE.slice(); const g = slices.slice(1).map((s, i) => 1 / Math.max(1e-9, (slices[i].r + s.r) / 2));
      const first = 1 / Math.max(1e-9, out + slices[0].r / 2); const last = 1 / Math.max(1e-9, inside + slices[n - 1].r / 2); const all = 1 / (out + inside + slices.reduce((a, s) => a + s.r, 0));
      const temp = new Float64Array(n); const c2 = new Float64Array(n); const d2 = new Float64Array(n); const got = Array(HOURS).fill(0); let sum = 0;
      for (let k = 0; k < MOST_DAYS * HOURS * FINE; k++) {
        const q = k < FINE ? 1 : 0;
        for (let i = 0; i < n; i++) {
          const left = i ? g[i - 1] : 0; const right = i < n - 1 ? g[i] : 0; const keep = slices[i].c * FINE / 3600;
          const b = keep + left + right + (i ? 0 : first) + (i < n - 1 ? 0 : last); const d = keep * temp[i] + (i ? 0 : q * first); const m = b - (i ? left * c2[i - 1] : 0);
          c2[i] = right / m; d2[i] = (d + (i ? left * d2[i - 1] : 0)) / m;
        }
        for (let i = n - 1; i >= 0; i--) temp[i] = d2[i] + (i < n - 1 ? c2[i] * temp[i + 1] : 0);
        const flow = last * temp[n - 1] / FINE; got[Math.floor(k / FINE) % HOURS] += flow; sum += flow;
        if ((k + 1) % (HOURS * FINE) === 0 && sum > 0.999 * all) break;
      }
      return got.map((x) => x / sum);
    }
    /** How much of a day's swing is left. @param {number[]} shares */
    const swingOf = (shares) => Math.hypot(...[Math.cos, Math.sin].map((f) => shares.reduce((a, x, k) => a + x * f(2 * Math.PI * k / HOURS), 0)));
    const told = (/** @type {Layer} */ l) => !!(l.density && l.density > 0 && l.capacity && l.capacity > 0 && l.conductivity && l.conductivity > 0);
    const late = new Map();
    /** How late the outdoor temperature comes through a build-up, whichever way it is written; null when it comes at once, as far as the model tells. @param {Layer[]|undefined} layers @param {number|null} u W/(m²·K), the element's own @returns {number[]|null} */
    function delayOf(layers, u) {
      if (!layers || !(u && u > 0)) return null; const key = u.toFixed(4) + JSON.stringify(layers.map((l) => [l.thickness, l.density, l.capacity, l.conductivity, l.vented])); if (late.has(key)) return late.get(key);
      const open = layers.map((l, i) => (l.vented ? i : -1)).filter((i) => i >= 0); const parts = open.length ? [layers.slice(0, open[0]), layers.slice(open[open.length - 1] + 1)] : [layers];
      const ways = parts.flatMap((part) => { const slices = part.filter(told).flatMap((l) => cut(l, l.thickness, 40)); const rest = Math.max(0, 1 / u - slices.reduce((a, s) => a + s.r, 0)); return !slices.length ? [null] : rest ? [through(slices, rest, 0), through(slices, 0, rest)] : [through(slices, 0, 0)]; });
      const got = ways.includes(null) ? null : /** @type {number[][]} */ (ways).reduce((a, b) => (swingOf(b) > swingOf(a) ? b : a)); if (late.size > 500) late.clear(); late.set(key, got); return got;
    }
    /** @param {Layer} l @param {number} d how much of it, metres @param {number} [most] slices, so that a very thick wall is quick too */
    function cut(l, d, most = Infinity) { const n = Math.min(most, Math.max(1, Math.ceil(d / SLICE - 1e-9))); return Array.from({ length: n }, () => ({ c: Number(l.density) * Number(l.capacity) * d / n, r: d / n / Number(l.conductivity) })); }
    /** The slices of a build-up from its surface to the middle, or to the first layer whose figures are not told. @param {Layer[]} layers */
    function slicesOf(layers) {
      let left = layers.reduce((a, l) => a + l.thickness, 0) / 2; const out = /** @type {Array<{c: number, r: number}>} */ ([]);
      for (const l of layers) {
        if (left <= 1e-9 || !told(l)) break;
        const d = Math.min(left, l.thickness); left -= d; out.push(...cut(l, d));
      }
      return out;
    }
    const kept = new Map();
    /**
     * A build-up's shares from the side turned to the room, or by the side that holds less where that is not told; null when that side's first layer, or neither side's, is told.
     * @param {Layer[]} layers @param {boolean} floor @param {number} [turn] 1 when the first layer is the nearest to the room, -1 when the last one is @returns {number[]|null}
     */
    function sharesOf(layers, floor, turn = 0) {
      if (turn < 0) return sharesOf(layers.slice().reverse(), floor, 1);
      const key = `${floor} ${turn}` + JSON.stringify(layers.map((l) => [l.thickness, l.density, l.capacity, l.conductivity])); if (kept.has(key)) return kept.get(key);
      const both = (turn ? [layers, layers] : [layers, layers.slice().reverse()]).map(slicesOf); const sides = both.map((s) => released(s, floor ? FLOOR : WALL));
      const got = both.every((s) => !s.length) ? null : sides[sides[0][0] >= sides[1][0] ? 0 : 1]; if (kept.size > 500) kept.clear(); kept.set(key, got); return got;
    }

    /** Which end of a build-up a room meets first: 1 its first layer, -1 its last, 0 not told. @param {{n: number[], sense: number}|undefined} laid the way its layers lie in the model @param {number[]|undefined} way out of the room */
    function turnOf(laid, way) { const d = laid && way ? laid.sense * laid.n.reduce((a, v, k) => a + v * way[k], 0) : 0; return Math.abs(d) < 0.5 ? 0 : Math.sign(d); }
    /** The way the layers of the elements lie, by element, where some build-up has more than one. @param {Uint8Array} bytes @param {Map<number, Layer[]>} layers read's @returns {Promise<Record<number, {n: number[], sense: number}>>} */
    async function waysOf(bytes, layers) { return [...layers.values()].some((l) => l.length > 1) ? (await ifcStep.drawing(bytes)).layers : {}; }

    /**
     * The shares of a room: the sun lies evenly over its closed surfaces, and a surface whose build-up is not told gives it back at once.
     * @param {{surfaces: Array<{id: number, face: string, way?: number[], area: number}>, closed: number}} room closed: the area of all its surfaces but the glass @param {Map<number, Layer[]>} layers read's @param {number|null} typed J/K that the room holds in all, where the model tells of nothing @param {Record<number, {n: number[], sense: number}>} [ways] waysOf's
     * @returns {{shares: number[], from: 'model'|'typed', known: number}|null} known: the share of the surfaces whose build-up is told
     */
    function ofRoom(room, layers, typed, ways = {}) {
      const all = Math.max(room.closed, room.surfaces.reduce((a, s) => a + s.area, 0)); if (!(all > 0)) return null;
      const got = /** @type {Array<{area: number, shares: number[]}>} */ (room.surfaces.map((s) => ({ area: s.area, shares: layers.has(s.id) ? sharesOf(/** @type {Layer[]} */ (layers.get(s.id)), s.face === 'floor', turnOf(ways[s.id], s.way)) : null })).filter((x) => x.shares));
      if (!got.length) return typed && typed > 0 ? { shares: released([{ c: typed / all, r: 0 }], WALL), from: 'typed', known: 0 } : null;
      const known = got.reduce((a, x) => a + x.area, 0) / all;
      return { shares: AT_ONCE.map((once, k) => once * (1 - known) + got.reduce((a, x) => a + x.shares[k] * x.area / all, 0)), from: 'model', known };
    }
    /** The heat in each hour of a day that is like the one before, when each hour's is given back by the shares. @param {number[]} heat W @param {number[]|null} shares */
    const spread = (heat, shares) => (!shares ? heat : heat.map((_x, h) => shares.reduce((a, part, k) => a + part * heat[(h - k + HOURS) % HOURS], 0)));

    /**
     * How thick a flat body is: twice its volume by the area of its two large faces, so that holes and bevelled ends count right; null for one that is not mostly two such faces.
     * @param {ArrayLike<number>} pos metres @param {ArrayLike<number>} ix @returns {number|null}
     */
    function thicknessOf(pos, ix) {
      const ways = /** @type {Array<{n: number[], area: number}>} */ ([]); let all = 0; let volume = 0; const o = [0, 1, 2].map((k) => pos[k]);
      for (let i = 0; i + 2 < ix.length; i += 3) {
        const [a, b, c] = [0, 1, 2].map((j) => [0, 1, 2].map((k) => pos[3 * ix[i + j] + k] - o[k])); const u = b.map((v, k) => v - a[k]); const w = c.map((v, k) => v - a[k]);
        const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]; const l = Math.hypot(...n); if (!(l > 1e-12)) continue; all += l / 2; volume += (a[0] * n[0] + a[1] * n[1] + a[2] * n[2]) / 6;
        const unit = n.map((v) => v / l); const own = ways.find((x) => Math.abs(x.n[0] * unit[0] + x.n[1] * unit[1] + x.n[2] * unit[2]) > 0.999); if (own) own.area += l / 2; else if (ways.length < 200) ways.push({ n: unit, area: l / 2 });
      }
      const top = Math.max(0, ...ways.map((x) => x.area)); return top > all / 2 && Math.abs(volume) > 0 ? 2 * Math.abs(volume) / top : null;
    }
    /** A model's own statements and what their arguments say (analysis/sun-skin reads them too). @param {string} id */
    async function statements(id) {
      const { engine } = await datasets.ensureOpen(id);
      return {
        number: (/** @type {any} */ x) => { const v = x && typeof x === 'object' && x.t !== undefined ? x.v : x; return typeof v === 'number' && Number.isFinite(v) ? v : null; },
        all: async (/** @type {string} */ where) => { const r = await engine.exec(`select id, upper(typ), attribut from _entities where ${where}`); return /** @type {Array<{id: number, typ: string, a: any[]}>} */ ((r[0] ? r[0].values : []).map((/** @type {any} */ x) => ({ id: Number(x[0]), typ: String(x[1]), a: schedule.argsOf(String(x[2] || '')) }))); },
        refs: (/** @type {any} */ x) => [x].flat().map((r) => (r && r.r !== undefined ? Number(r.r) : 0)).filter(Boolean),
      };
    }
    const old = new WeakMap();
    /** IFC2X3's own statements of what a material is like, which the dataset's tables leave out; none in a later schema. @param {Uint8Array} bytes @returns {Promise<Array<{id: number, typ: string, a: any[]}>>} */
    function oldFacts(bytes) {
      if (!/FILE_SCHEMA\s*\(\s*\(\s*'IFC2X/i.test(new TextDecoder('latin1').decode(bytes.subarray(0, 65536)))) return Promise.resolve([]);
      if (!old.has(bytes)) old.set(bytes, stepPick.pick(bytes, { classes: ['IFCGENERALMATERIALPROPERTIES', 'IFCTHERMALMATERIALPROPERTIES', 'IFCOPTICALMATERIALPROPERTIES'] }).then((/** @type {any} */ got) => got.records.map((/** @type {any[]} */ r) => ({ id: r[0], typ: r[1], a: r[2] }))));
      return old.get(bytes);
    }
    const FLAT = /^IFC(WALL|SLAB|ROOF|COVERING|PLATE)/;

    /**
     * The build-ups of a model's elements, from their own material or their type's. @param {string} id @param {Uint8Array} bytes @param {Array<{id: number, type: string, pos: ArrayLike<number>, ix: ArrayLike<number>}>} [bodies] engines/ifc's, for those of one material without layers
     * @returns {Promise<Map<number, Layer[]>>} by the element, and the type that has its own, only those with a layer whose three figures are told
     */
    async function read(id, bytes, bodies = []) {
      const { number, all, refs } = await statements(id); const out = new Map(); const NAMES = /** @type {Record<string, string>} */ ({ MassDensity: 'density', SpecificHeatCapacity: 'capacity', ThermalConductivity: 'conductivity' });
      const facts = new Map(); const put = (/** @type {number} */ m, /** @type {string} */ name, /** @type {any} */ v) => { const x = number(v); if (m && name && x !== null && x > 0) facts.set(m, Object.assign(facts.get(m) || {}, { [name]: x })); };
      const props = new Map((await all(`upper(typ) = 'IFCPROPERTYSINGLEVALUE' and (${Object.keys(NAMES).map((n) => `attribut like '%''${n}''%'`).join(' or ')})`)).map((/** @type {any} */ p) => [p.id, p.a]));
      for (const s of (await all("upper(typ) in ('IFCMATERIALPROPERTIES', 'IFCEXTENDEDMATERIALPROPERTIES')")).concat(await oldFacts(bytes))) {
        const four = s.typ === 'IFCMATERIALPROPERTIES'; const [m] = refs(four ? s.a[3] : s.a[0]);
        if (s.typ === 'IFCGENERALMATERIALPROPERTIES') put(m, 'density', s.a[3]);
        else if (s.typ === 'IFCTHERMALMATERIALPROPERTIES') { put(m, 'capacity', s.a[1]); put(m, 'conductivity', s.a[4]); } else if (s.typ !== 'IFCOPTICALMATERIALPROPERTIES') for (const p of refs(four ? s.a[2] : s.a[1])) { const a = props.get(p); if (a) put(m, NAMES[a[0]], a[2]); }
      }
      if (![...facts.values()].some((f) => f.density && f.capacity && f.conductivity)) return out;
      const units = await basis.load(bytes).then((b) => new Map(b.units.map((/** @type {any} */ u) => [u.kind, u.factor])), () => new Map()); const by = (/** @type {string} */ kind) => units.get(kind) || 1;
      const times = (/** @type {any} */ v, /** @type {string} */ kind) => (v ? v * by(kind) : null); const si = (/** @type {any} */ f) => ({ density: times(f.density, 'MASSDENSITYUNIT'), capacity: times(f.capacity, 'SPECIFICHEATCAPACITYUNIT'), conductivity: times(f.conductivity, 'THERMALCONDUCTANCEUNIT') });
      const layers = new Map((await all("upper(typ) in ('IFCMATERIALLAYER', 'IFCMATERIALLAYERWITHOFFSETS')")).map((/** @type {any} */ l) => {
        // A layer that air goes through holds nothing for the room.
        const vented = !!(l.a[2] && (l.a[2].e === 'T' || l.a[2].v === true)); return [l.id, Object.assign({ thickness: (number(l.a[1]) || 0) * by('LENGTHUNIT') }, si(vented ? {} : facts.get(refs(l.a[0])[0]) || {}), vented ? { vented } : {})];
      }));
      const sets = new Map(); for (const s of await all("upper(typ) = 'IFCMATERIALLAYERSET'")) { const list = refs(s.a[0]).map((x) => layers.get(x)).filter((l) => l && l.thickness > 0); if (list.some((l) => l.density && l.capacity && l.conductivity)) sets.set(s.id, list); }
      for (const u of await all("upper(typ) = 'IFCMATERIALLAYERSETUSAGE'")) { const s = sets.get(refs(u.a[0])[0]); if (s) sets.set(u.id, s); }
      const said = new Map(); for (const r of await all("upper(typ) = 'IFCRELASSOCIATESMATERIAL'")) for (const e of refs(r.a[4])) said.set(e, refs(r.a[5])[0]);
      // One material of its own, or a list or a set of parts with that one alone.
      const single = new Map([...facts].filter(([, f]) => f.density && f.capacity && f.conductivity));
      for (const x of await all("upper(typ) in ('IFCMATERIALLIST', 'IFCMATERIALCONSTITUENTSET', 'IFCMATERIALCONSTITUENT')")) { const list = refs(x.typ === 'IFCMATERIALLIST' ? x.a[0] : x.a[2]); if (list.length === 1 && x.typ !== 'IFCMATERIALCONSTITUENTSET') { const f = single.get(list[0]); if (f) single.set(x.id, f); } }
      for (const x of await all("upper(typ) = 'IFCMATERIALCONSTITUENTSET'")) { const list = refs(x.a[2]); const f = list.length === 1 && single.get(list[0]); if (f) single.set(x.id, f); }
      const shaped = new Map(bodies.filter((b) => FLAT.test(b.type)).map((b) => [b.id, b])); const material = new Map(said);
      for (const [e, m] of said) if (sets.has(m)) out.set(e, sets.get(m));
      for (const r of await all("upper(typ) = 'IFCRELDEFINESBYTYPE'")) { const type = refs(r.a[5])[0]; const own = out.get(type); for (const e of refs(r.a[4])) if (!said.has(e)) { if (own) out.set(e, own); else if (said.has(type)) material.set(e, said.get(type)); } }
      if (shaped.size) for (const [e, m] of material) { const f = single.get(m); const b = shaped.get(e); if (!f || !b || out.has(e)) continue; const thickness = thicknessOf(b.pos, b.ix); if (thickness) out.set(e, [Object.assign({ thickness }, si(f))]); }
      return out;
    }
    return { released, through, delayOf, thicknessOf, slicesOf, sharesOf, turnOf, waysOf, ofRoom, spread, statements, oldFacts, read };
  });
})();
