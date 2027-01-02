// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Building analyses on a model's own geometry (P-432; Byggnadsanalys in Analysera): daylight, distances for escape, outdoor air,
 * reverberation, heating need, solar cells and hours of sun. Each is an estimate by a published method with its inputs and what is missing written
 * out; none says that a building meets the rules. The geometry is worked out in analysis/room-core, in a worker.
 *
 * Rules and methods, read 2026-12-23:
 * - Daylight: BFS 2024:8 4 kap. 1 § (a daylight factor of at least 1.0 per cent for at least half of the assessed area of the rooms of
 *   a dwelling where people stay more than briefly) and Boverket's guidance (evenly spread points, the area nearest the walls left out).
 *   Glass is windows, doors that state GlazingAreaFraction, and the panels of curtain walls (P-1047); neither the rules nor the
 *   guidance tells them apart, so that every pane counts alike is the app's reading. The guidance says besides that no difference is
 *   made between direct and indirect light, and that the light may pass several panes (read 2026-12-25). Glass under the working plane:
 *   BRE's way is to take that part as a window of its own times the floor's reflectance (read as quoted in a consultant's published
 *   report; the guide itself is sold). Held against path tracing under the same sky (Blender Cycles, a room of 4 × 5 m, P-1366): the
 *   mean 0–4 per cent from it for a window, a glazed door and a glass front with an open view; with a house in front 13–21 per cent
 *   higher, which is a difference of assumptions (2026-12-25): the method gives what stands in front a fifth of the light of the sky it
 *   hides, whatever its colour, while the traced house reflects 20 per cent of what falls on it. With 30 per cent our own path tracing
 *   gives the same means within 5 per cent for houses 6 m high at 6 m, 12 and 24 m at 12 m and 9 m at 24 m; with 20 per cent the app is
 *   2–22 per cent higher. The note says so, and the person may state another
 *   reflectance (P-2681): with 20 to 70 per cent the means are then within 7 per cent of the traced, but 11 lower for the tallest house at 20. Low glass alone comes out too low.
 * - Escape: BFS 2024:7 7 kap. 16 §, 19 § (45, 30 or 15 m by occupancy class, measured at right angles), 21 § (sprinklers) and 22 §
 *   (less by four times the level difference on the way); the ways are analysis/ways'. Held against them only when the person has chosen the class.
 *   Finland's (848/2017 32 §) and Iceland's (9.5.6) ways are counted in another way than the app measures, so only what holds however they
 *   are counted is said to be within or too far, and the rest is for a person (P-1629, `wayVerdict`). A level difference in Finland
 *   counts four times, as the ministry's memorandum says is usual, not the decree: it can bring a way within, never put it too far (P-1765).
 * - Hours of sun (P-1419, B-278): a figure for a day and hours the person chooses, never a verdict, as no building rule in force that we
 *   have found gives a number of hours. The sun stands as data/sun says; a room is sunlit while its rays reach glass of the room, and a
 *   place outdoors (an external IfcSpace, or one named as a patio or balcony) while they reach its ground.
 * - Outdoor air: BFS 2024:8 3 kap. 5 § for dwellings (0.35 l/s per m², 4.0 l/s per person in a room); AFS 2023:12 5 kap. 4 § for
 *   workplaces (7 l/s per person and 0.35 l/s per m²).
 * - Reverberation: Sabine's formula T = 0.161 V / A. BFS 2024:10 2 kap. 9 § names the reverberation time without a figure; its
 *   reference for furnished rooms is 0.5 s (1 kap.).
 * - Heating: a steady balance with the design winter temperature (Boverket and SMHI) for the power and SMHI's normal monthly means
 *   1991–2020 for the year. The sun's share is not counted.
 * - Cooling: the need per room hour by hour is analysis/cooling's.
 * - Solar cells: SMHI's normal global radiation; its diffuse share by Erbs, Klein and Duffie (1982), over the day by Collares-Pereira
 *   and Rabl (1979), on the tilted surface by Liu and Jordan's isotropic sky (1963). BFS 2026:9 2 kap. 9 § asks for the possibility of
 *   solar energy to be weighed.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/building-analysis', ['data/datasets', 'data/model', 'data/photo-camera', 'engines/ifc-said', 'analysis/areas', 'analysis/area-measure', 'analysis/design-checks', 'analysis/energy', 'analysis/energy-number', 'analysis/building-model', 'analysis/cooling', 'analysis/ways', 'data/sun', 'platform/storage/idb', 'data/rulesets', 'data/ruleset-choice', 'data/country'],
    (datasets, model, camera, ifc, areas, areaMeasure, design, energy, number, shared, cooling, ways, sunAt, idb, rulesets, choice, country) => {
    const KINDS = ['daylight', 'escape', 'air', 'reverberation', 'heat', 'cooling', 'solar', 'sun'];
    const { SOLIDS, WINDOWS, AIR, clock, sunsOf, compute, stated, glassOf } = shared;
    const KEY = 'analysis.building';
    /** What the person may change, with the app's own assumptions; '' is not told. */
    const DEFAULTS = { place: '', tau: '0.70', glazing: '0.75', facade: '0.30', occupancy: '', sprinkler: false, protection: '0', roomHeight: '', use: 'dwelling', alphaFloor: '', alphaCeiling: '', alphaWall: '', furniture: '', target: '0.5', indoor: '21', constant: '1',
      airflow: '0.35', recovery: '', leakage: '', gains: '', usable: '70', modules: '200', ratio: '0.80', sunDay: `${new Date().getFullYear()}-03-20`, sunFrom: '', sunTo: '', ...cooling.DEFAULTS };
    /** Reflectances of an ordinary light room (floor, walls, ceiling), the app's assumption. */
    const REFLECTANCE = { floor: 0.2, wall: 0.5, ceiling: 0.7 };
    /** How much of the light the houses opposite reflect, 0 to 1 or in per cent as the glass is; what is no such number is the method's own. The wall's own niche outside the glass counts with it. @param {any} v */
    const facadeOf = (v) => { const x = num(v.facade); return x === null || x > 100 ? Number(DEFAULTS.facade) : x > 1 ? x / 100 : x; };
    /** The figures the analyses are held against (data/rulesets): BFS 2024:7, 2024:8 and AFS 2023:12. */
    const FIRE = rulesets.valuesOf('se-fire-bfs2024');
    /** The subject of the register each analysis is held against, and what of it the workspace uses (its choice and own figures, data/ruleset-choice). */
    const subjectOf = (kind, use) => ({ daylight: 'daylight', escape: use === 'work' ? 'work' : 'fire', air: use === 'work' ? 'workair' : 'air', reverberation: 'acoustics' }[kind] || '');
    /** What the rooms are used for, which the register's subject goes by: of a way to an exit it is told by the class chosen (a workplace's own guide values). @param {string} kind @param {any} v */
    const useOf = (kind, v) => (kind === 'escape' ? (forWork(v.occupancy) ? 'work' : '') : v.use);
    const rulesFor = (kind, use) => { const subject = subjectOf(kind, use); return subject ? choice.figures(subject) : null; };
    const { STAY, BED, LIVING, UNIT } = shared.ROOMS;
    /** Places outdoors, by their name. */
    const PATIO = /uteplats|balkon|altan|terrass|loggia|freisitz|dachgarten|(^|[^a-zåäö])(patio|balcony|terrace|veranda)/i;
    /** The rooms whose name says that they are a stairwell or a corridor. */
    const STAIRWELL = /trapphus|trapprum|stair ?(well|case)|treppen(haus|raum)/i; const CORRIDOR = /korridor|corridor|flur(?![a-zäöüß])|laubengang/i;
    const TRUE = /^(true|t|1|sant|ja|\.t\.)$/i;
    const num = number.num;
    const sum = (list, f) => list.reduce((a, x) => a + (f(x) || 0), 0);
    const round = (v, d = 1) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v * 10 ** d) / 10 ** d : null);

    /** @type {Promise<{dvut: any[][], temperature: Record<string, any[]>, radiation: any[][]}>|null} */ let climate = null;
    /** Boverket's places with their design winter temperatures, and SMHI's normal values. */
    function tables() {
      if (!climate) climate = Promise.all([number.tables(), D.assets.loadText('presets/energi/klimat.json').then((x) => JSON.parse(x))]).then(([a, b]) => ({ dvut: a.dvut, temperature: b.temperature, radiation: b.radiation })).catch((err) => { climate = null; throw err; });
      return climate;
    }
    /** The workspace's own reverberation time, undefined without one, and '' where the app holds no rules for the country. */
    const ownTarget = () => { const f = choice.figures('acoustics'); return f.own.reverberation !== undefined ? f.own.reverberation : f.values && f.values.reverberation !== undefined ? undefined : ''; };
    /** The inputs kept for a model, in the browser. @param {string} id @returns {Promise<Record<string, any>>} */
    async function kept(id) { const all = await idb.getSetting(KEY, {}); const own = ownTarget(); return Object.assign({}, DEFAULTS, own === undefined ? {} : { target: String(own) }, (all && all[id]) || {}); }
    /** @param {string} id @param {Record<string, any>} v */
    async function keep(id, v) {
      // The reverberation time of the rules is no answer of the person's: kept, it would follow the model to another country's.
      const own = ownTarget(); const { target, ...rest } = v; const one = String(target) === String(own === undefined ? DEFAULTS.target : own) ? rest : v;
      await idb.changeSetting(KEY, {}, (all) => Object.assign({}, all, { [id]: one }));
    }

    // ---- the arithmetic ----
    /** Each dwelling's assessed area and the share of it with a daylight factor of 1 per cent or more. @param {any[]} rooms with `stay`, `unit`, `assessed`, `share` */
    function daylightSum(rooms) {
      const units = new Map();
      for (const r of rooms) if (r.stay && r.assessed > 0) { const u = units.get(r.unit) || { unit: r.unit, area: 0, lit: 0 }; u.area += r.assessed; u.lit += r.assessed * r.share; units.set(r.unit, u); }
      return Array.from(units.values()).map((u) => ({ unit: u.unit, area: u.area, share: u.lit / u.area }));
    }
    /** The rules of escape in effect that have distances, null where the app holds none for the country. @returns {any} */
    const escapeRules = (occupancy = '') => { const f = /** @type {any} */ (choice.figures(forWork(occupancy) ? 'work' : 'fire')).values; return f && f.escape ? f : null; };
    /** The classes of the workplaces' own rules, only where the person has chosen those (Germany's ASR A2.3, P-2845). @returns {Record<string, any>} */
    const workClasses = () => (/** @type {any} */ (choice.figures('work')).values || {}).escape || {};
    const forWork = (/** @type {string} */ occupancy) => !!occupancy && Object.hasOwn(workClasses(), occupancy);
    /** Whether the distances go by an alarm and sprinklers together and by the height of the rooms (Finland). */
    const byProtection = () => { const f = escapeRules(); return !!f && Object.values(f.escape).some(Array.isArray); };
    /**
     * The longest way to an exit by the rules in effect: BFS 2024:7 7 kap. 19 and 21 §§ in Sweden. @param {string} occupancy @param {boolean|number} sprinkler sprinklers, or what
     *   protects the area where the rules tell that apart: 0 nothing, 1 an alarm or sprinklers, 2 both
     * @param {number|null} [height] the rooms' mean height, metres; the strictest when it is not told @returns {number|null} null when no class is chosen
     */
    function escapeLimit(occupancy, sprinkler, height = null) {
      const f = escapeRules(occupancy); const m = f ? f.escape[occupancy] : null; if (!m) return null;
      if (Array.isArray(m)) { const x = m[Number(sprinkler) || 0]; return Array.isArray(x) ? x[0] + (x[1] - x[0]) * Math.min(1, Math.max(0, ((height || 3) - 3) / 7)) : x; }
      return !sprinkler || !f.sprinkler ? m : m * (f.sprinkler[occupancy] || f.sprinkler.any);
    }
    /** The straight line between a way's ends, 0 for one on several storeys or without its points. @param {any} r */
    const straightOf = (r) => { const w = r.way || []; const p = w.length === 1 ? w[0].pts || [] : []; return p.length > 1 ? Math.hypot(p[0][0] - p[p.length - 1][0], p[0][1] - p[p.length - 1][1]) : 0; };
    /**
     * A room's way against the longest one. The app measures at right angles to the nearest exit and cannot tell which part of the way leads one
     * way only; where the rules count that part twice, or measure the shortest way that can be walked, only what holds in every case is said.
     * @param {any} r a room of analysis/ways @param {number} limit @param {string} occupancy @param {any} way the rules' `way`, or nothing @param {number} [level] how many metres one of height counts as (the rules' `level`)
     * @returns {string} 'within', 'over', 'guide' (past a guide value) or 'judge'
     */
    function wayVerdict(r, limit, occupancy, way, level) {
      const whole = ways.measured(r, level); if (!way) return whole > limit ? 'over' : 'within';
      // A limit for the straight line and another, `along` times it, for the walk (ASR A2.3 section 5): too far only on one storey, where the line and the shortest walk are known; past a stair the exit may be nearer.
      if (way.along) return whole <= limit ? 'within' : !r.level && r.from !== 'stair' && (straightOf(r) > limit || r.distance / Math.SQRT2 > limit * way.along) ? 'guide' : 'judge';
      // At right angles a way is at most the square root of two longer than the shortest. How a stair is counted is not in such rules themselves:
      // their usual factor (`level`) counts towards what is within, but nothing is too far by it alone, and without one a stair is for a person.
      const least = way.straight ? r.distance / Math.SQRT2 : whole; const most = way.straight && r.level && !level ? Infinity : whole * ((way.once || []).includes(occupancy) ? 1 : way.common);
      return most <= limit ? 'within' : least > limit * ((way.over || {})[occupancy] || 1) ? (way.guide ? 'guide' : 'over') : 'judge';
    }
    /** What a door takes of its own width with its frame, as the building rules' checks count it. */
    const FRAME = 0.1; const MORE = ['within', 'nopeople', 'judge', 'narrow'];
    /**
     * The least free width for so many people (ASR A2.3 table 1): a door's or a way's, between the rows only where the rules let it (`between`). @param {number} n @param {boolean} door @param {any} f the rules' `widths` and `between`
     * @returns {number|null} metres; null for more than the table has
     */
    function widthFor(n, door, f) {
      const at = f.widths.findIndex((/** @type {number[]} */ r) => n <= r[0]); if (at < 0) return null; const k = door ? 1 : 2; const row = f.widths[at];
      if (n <= f.between || !at) return row[k]; const low = f.widths[at - 1]; return low[k] + (row[k] - low[k]) * (n - low[0]) / (row[0] - low[0]);
    }
    /**
     * Each room's way against the width its people ask for (P-2902): everyone goes the way the analysis found, so a door or a hall is asked for the people of all
     * rooms whose way goes through it, and the place that decides is told. A workroom without its number of people leaves the answer open, never a place too narrow.
     * @param {any[]} rooms ways.escape's with `doors`, `halls`, `exit` and `people` (null when not said) @param {any} f the rules' figures @returns {Map<any, {id: any, door: boolean, people: number, width: number, need: number|null, verdict: string}>} by room
     */
    function widthsOf(rooms, f) {
      const places = new Map(); const mine = new Map();
      const put = (/** @type {any} */ r, /** @type {string} */ key, /** @type {any} */ x) => { let p = places.get(key); if (!p) places.set(key, p = Object.assign({ people: 0, unknown: 0 }, x)); p.low = Math.min(p.low, x.low); p.high = Math.min(p.high, x.high); if (r.people > 0) p.people += r.people; else if (r.people === null && shared.ROOMS.WORK.test(`${r.name} ${r.longName}`)) p.unknown++; if (!mine.has(r.id)) mine.set(r.id, []); if (!mine.get(r.id).includes(p)) mine.get(r.id).push(p); };
      const halls = new Set(rooms.flatMap((r) => (r.halls || []).map((/** @type {any} */ h) => h.id + '>' + r.exit)));
      for (const r of rooms) {
        for (const d of r.doors || []) put(r, 'd' + d.id, { id: d.id, door: true, hole: !!d.hole, low: d.width, high: d.width });
        for (const h of r.halls || []) put(r, h.id + '>' + r.exit, { id: h.id, door: false, grid: h.cell, low: h.low, high: h.high });
        // The people in the hall itself go through it as well.
        if (halls.has(r.id + '>' + r.exit)) put(r, r.id + '>' + r.exit, { id: r.id, door: false, grid: 0.1, low: Infinity, high: Infinity });
      }
      for (const p of places.values()) {
        const need = p.need = p.people > 0 ? widthFor(p.people, p.door, f) : null; const spare = p.door ? (p.hole ? 0 : FRAME) : p.grid; const least = f.widths[0][p.door ? 1 : 2];
        // A hall is read on a grid (a decimetre, coarser in a very large model): it is too narrow, or wide enough, only past a cell of it.
        if (!p.people) p.verdict = !p.unknown ? '' : p.high + (p.door ? 0 : p.grid) < least - 0.005 ? 'narrow' : 'nopeople';
        else if (need === null) p.verdict = 'judge'; else p.verdict = p.high + (p.door ? 0 : p.grid) < need - 0.005 ? 'narrow' : p.unknown || p.low - spare < need - 0.005 ? 'judge' : 'within';
        if (!p.people && p.verdict === 'narrow') p.need = least;
      }
      const left = (/** @type {any} */ p) => p.high - (p.need === null ? Infinity : p.need);
      return new Map(Array.from(mine, ([id, list]) => { const p = list.filter((/** @type {any} */ x) => x.verdict).sort((/** @type {any} */ a, /** @type {any} */ b) => MORE.indexOf(b.verdict) - MORE.indexOf(a.verdict) || (left(a) - left(b) || 0))[0]; return /** @type {[any, any]} */ ([id, p ? { id: p.id, door: p.door, people: p.people, width: p.high, need: p.need, verdict: p.verdict } : null]); }).filter((x) => x[1]));
    }
    /** The outdoor air a room needs, in l/s; null for a workplace whose people are not told. @param {string} use 'dwelling' or 'work' @param {number} area @param {number|null} people */
    function airNeed(use, area, people) { const f = /** @type {any} */ (rulesFor('air', use)).values || {}; if (!(f.area >= 0)) return null; return use === 'work' && !f.larger ? (people === null ? null : f.person * people + f.area * area) : Math.max(f.area * area, (f.person || 0) * (people || 0)); }
    /**
     * Sabine's reverberation time. @param {{floor: number, ceiling: number, wall: number, volume: number}} room m², m³
     * @param {{floor: number|null, ceiling: number|null, wall: number|null, furniture: number|null}} alpha absorption coefficients, and the furnishing's absorption per m² of floor @param {number|null} target seconds
     * @returns {{absorption: number|null, time: number|null, need: number|null}} `need`: the absorption area the target asks for
     */
    function reverberation(room, alpha, target) {
      const need = target ? 0.161 * room.volume / target : null;
      if (alpha.floor === null || alpha.ceiling === null || alpha.wall === null) return { absorption: null, time: null, need };
      const absorption = room.floor * alpha.floor + room.ceiling * alpha.ceiling + room.wall * alpha.wall + room.floor * (alpha.furniture || 0);
      return { absorption, time: absorption > 0 ? 0.161 * room.volume / absorption : null, need };
    }
    /**
     * The glass of a room as Denmark's guidance to BR18 § 379 counts it: each window's glass by its light transmittance, more for roof lights and for windows in several faces, less in a deep room.
     * Neither thick walls nor what shades a window are taken off. @param {any} room room-core's answer with `faces` and `depth` @param {Map<number, any>} windows building-model's by id @param {any} c the set's `counts` @returns {number} m²
     */
    function countedGlass(room, windows, c) {
      const sides = [];
      for (const f of room.faces || []) {
        const w = windows.get(f.id); if (!w) continue; const roof = f.tilt <= c.lean; const area = f.area * w.glass * w.light / c.light * (roof ? c.roof : 1);
        const turn = (/** @type {number} */ b) => { const d = Math.abs(b - f.bearing) % 360; return Math.min(d, 360 - d); };
        const same = sides.find((s) => s.roof === roof && (roof || turn(s.bearing) < 45)); if (same) same.area += area; else sides.push({ roof, bearing: f.bearing, area });
      }
      const areas = sides.map((s) => s.area); const sum2 = areas.reduce((a, x) => a + x, 0);
      return sum2 * (areas.length > 1 && Math.min(...areas) >= c.least * Math.max(...areas) ? c.faces : 1) * (room.depth !== null && room.depth > c.over ? c.deep : 1);
    }
    /**
     * The least outdoor air to each room by the guide the set names (Finland, 2019): `room` to one people live in, `bed` to the dwelling's largest bedroom and to every one larger than `large`.
     * @param {any[]} rooms with `floor`, `unit` and names @param {any} f the set's figures @returns {Map<number, number>} l/s by the room's id
     */
    function roomAir(rooms, f) {
      const out = new Map(); if (!f || !f.room) return out; const says = (/** @type {RegExp} */ re, /** @type {any} */ r) => re.test(`${r.name} ${r.longName}`); const largest = new Map();
      for (const r of rooms) if (says(BED, r)) { const now = largest.get(r.unit); if (!now || r.floor > now.floor) largest.set(r.unit, r); }
      for (const r of rooms) if (says(BED, r) || says(LIVING, r)) out.set(r.id, says(BED, r) && (r.floor > f.large || largest.get(r.unit) === r) ? f.bed : f.room);
      return out;
    }
    const DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    /**
     * The heating need. @param {{ua: number, bridges: number|null, area: number, airflow: number|null, recovery: number|null, leakage: number|null, gains: number|null, indoor: number, winter: number|null, months: number[]|null}} x
     *   W/K, W/K, m², l/s per m², per cent, l/s per m², W/m², °C
     */
    function heating(x) {
      const air = AIR * (x.airflow || 0) * x.area * (1 - Math.min(100, x.recovery || 0) / 100); const leak = AIR * (x.leakage || 0) * x.area;
      const loss = x.ua + (x.bridges || 0) + air + leak;
      const power = x.winter === null ? null : loss * Math.max(0, x.indoor - x.winter) / 1000;
      const year = x.months ? x.months.reduce((a, te, m) => a + Math.max(0, loss * (x.indoor - te) - (x.gains || 0) * x.area) * DAYS[m] * 24 / 1000, 0) : null;
      return { air, leak, loss, power, perArea: power !== null && x.area > 0 ? power * 1000 / x.area : null, year, yearPerArea: year !== null && x.area > 0 ? year / x.area : null };
    }
    /** The mean day of each month (Klein 1977). */
    const MEAN = [17, 47, 75, 105, 135, 162, 198, 228, 258, 288, 318, 344];
    /**
     * The year's radiation on a tilted surface, kWh per m². @param {number} latitude degrees @param {number[]} level kWh/m² per month on a level surface
     * @param {number} tilt degrees @param {number} bearing degrees clockwise from north
     */
    function tilted(latitude, level, tilt, bearing) {
      const R = Math.PI / 180; const f = latitude * R; const b = tilt * R; const g = (bearing - 180) * R; let year = 0;
      for (let m = 0; m < 12; m++) {
        const H = level[m] / DAYS[m]; const d = 23.45 * R * Math.sin(2 * Math.PI * (284 + MEAN[m]) / 365);
        const ground = 0.2 * (1 - Math.cos(b)) / 2; const view = (1 + Math.cos(b)) / 2;
        const ws = Math.acos(Math.max(-1, Math.min(1, -Math.tan(f) * Math.tan(d))));
        const H0 = 24 / Math.PI * 1.367 * (1 + 0.033 * Math.cos(2 * Math.PI * MEAN[m] / 365)) * (Math.cos(f) * Math.cos(d) * Math.sin(ws) + ws * Math.sin(f) * Math.sin(d));
        // No sun over the horizon to speak of: what there is comes from the whole sky.
        if (!(H0 > 0.05)) { year += H * (view + ground) * DAYS[m]; continue; }
        const k = Math.max(0.3, Math.min(0.8, H / H0));
        const share = ws <= 81.4 * R ? 1.391 - 3.56 * k + 4.189 * k ** 2 - 2.137 * k ** 3 : 1.311 - 3.022 * k + 3.427 * k ** 2 - 1.821 * k ** 3;
        const Hd = H * share; const n = 96; const step = 2 * ws / n; const low = Math.sin(ws) - ws * Math.cos(ws); let beam = 0;
        const a1 = 0.409 + 0.5016 * Math.sin(ws - 60 * R); const b1 = 0.6609 - 0.4767 * Math.sin(ws - 60 * R);
        for (let i = 0; i < n; i++) {
          // Per hour angle: the day's share at this hour, times pi/24 per hour and 12/pi hours per radian.
          const w = -ws + (i + 0.5) * step; const rd = (Math.cos(w) - Math.cos(ws)) / low; const direct = Math.max(0, H * (a1 + b1 * Math.cos(w)) - Hd) * rd * step / 2;
          const cz = Math.sin(f) * Math.sin(d) + Math.cos(f) * Math.cos(d) * Math.cos(w); if (cz < 0.035) continue;
          const ct = Math.sin(d) * Math.sin(f) * Math.cos(b) - Math.sin(d) * Math.cos(f) * Math.sin(b) * Math.cos(g) + Math.cos(d) * Math.cos(f) * Math.cos(b) * Math.cos(w)
            + Math.cos(d) * Math.sin(f) * Math.sin(b) * Math.cos(g) * Math.cos(w) + Math.cos(d) * Math.sin(b) * Math.sin(g) * Math.sin(w);
          beam += direct * Math.max(0, ct) / cz;
        }
        year += (beam + Hd * view + H * ground) * DAYS[m];
      }
      return year;
    }
    /** The radiation station nearest a place. @param {any[][]} list @param {number} lat @param {number} lon @returns {{station: any[], km: number}} */
    function nearest(list, lat, lon) {
      const far = (s) => Math.hypot(s[1] - lat, (s[2] - lon) * Math.cos(lat * Math.PI / 180)); const station = list.reduce((a, b) => (far(b) < far(a) ? b : a));
      return { station, km: far(station) * 111.2 };
    }

    // ---- the model ----
    const bytesOf = (file) => (file.bytes instanceof Uint8Array ? file.bytes : new Uint8Array(file.bytes));
    /**
     * Run one analysis on a model. @param {string} id @param {string} kind one of KINDS @param {Record<string, any>} v the inputs (DEFAULTS)
     * @returns {Promise<any>} what tableOf and noteOf read
     */
    const run = (id, kind, v) => datasets.whole(id, () => runNow(id, kind, v));
    async function runNow(id, kind, v) {
      // What the workspace used when the analysis was made goes with its answer.
      const rules = rulesFor(kind, useOf(kind, v)); const got = await runOf(id, kind, v); return rules ? Object.assign(got, { rules }) : got;
    }
    async function runOf(id, kind, v) {
      if (kind === 'heat') return heatOf(id, v); if (kind === 'cooling') return cooling.run(id, v);
      const file = await model.original(id);
      if (!file) throw new Error(D.t('model.structure.nofile'));
      const bytes = bytesOf(file);
      if (kind === 'solar') return solarOf(id, bytes, v);
      if (kind === 'escape') {
        const f = escapeRules(v.occupancy) || {}; const got = await ways.escape(id, { widths: !!f.widths }); const more = /** @type {any} */ ({});
        if (f.widths) {
          const said = await stated(id, ['OccupancyNumber']); for (const r of got.rooms) { const n = (said.get(r.id) || {}).OccupancyNumber; r.people = n === undefined ? null : n; }
          const { engine } = await datasets.ensureOpen(id); const doors = Array.from(new Set(got.rooms.flatMap((r) => (r.doors || []).map((/** @type {any} */ d) => Number(d.id))))); const named = new Map(got.rooms.map((r) => [r.id, `${r.name} ${r.longName}`.trim()]));
          for (let i = 0; i < doors.length; i += 500) { const rows = await engine.exec(`select id, namn from data where id in (${doors.slice(i, i + 500).join(',')})`); for (const r of rows[0] ? rows[0].values : []) named.set(Number(r[0]), String(r[1] || '')); }
          more.widths = widthsOf(got.rooms, f); more.names = named; more.silent = got.rooms.filter((r) => r.people === null && shared.ROOMS.WORK.test(`${r.name} ${r.longName}`)).length;
        }
        return Object.assign(got, more, { kind, v, limit: escapeLimit(v.occupancy, byProtection() ? Number(v.protection) : !!v.sprinkler, num(v.roomHeight)), way: f.way, steep: f.level });
      }
      const sunny = kind === 'sun'; const outdoors = (r) => r.external || PATIO.test(`${r.name} ${r.longName}`);
      const place = sunny ? await sunAt.placeOf(id) : null; if (sunny && !place) return { kind, rooms: [], v, place };
      const suns = sunny ? sunsOf(place, /** @type {any} */ (v)) : [];
      const listed = (await areas.areasOf(id)).rooms.filter((r) => r.kind !== 'GFA' && (sunny || !r.external));
      if (!listed.length) return { kind, rooms: [], v, place };
      const bodies = await D.require('data/wall-parts').bodies(ifc, bytes, kind === 'daylight' || sunny ? ['IFCSPACE', ...WINDOWS, ...SOLIDS, 'IFCPLATESTANDARDCASE', 'IFCMEMBER', 'IFCMEMBERSTANDARDCASE'] : ['IFCSPACE']);
      const spaces = new Map(bodies.filter((b) => b.type === 'IFCSPACE' && b.ix.length > 2).map((b) => [b.id, b]));
      const rooms = listed.filter((r) => spaces.has(r.id)); const shapes = rooms.map((r) => spaces.get(r.id)); const without = listed.length - rooms.length;
      if (!rooms.length) return { kind, rooms: [], v, without, place };
      const join = (got) => {
        const by = new Map(got.map((x) => [x.id, x]));
        return rooms.map((r) => { const zone = /** @type {any} */ (r).zones ? /** @type {any} */ (r).zones.find((z) => z.names.some((n) => UNIT.test(n))) : null; return Object.assign({}, r, by.get(r.id), { stay: STAY.test(`${r.name} ${r.longName}`), unit: zone ? String(zone.id) : '' }); });
      };
      if (sunny) {
        const { windows, solids, ...glass } = await glassOf(id, bodies, v); const open = rooms.map(outdoors);
        const got = await compute({ task: 'sun', rooms: shapes, open, windows, solids, suns }); const bent = got.opaque.length;
        return { kind, v, without, place, up: suns.reduce((a, s) => a + s.m, 0), glass: Object.assign(glass, { panels: glass.panels - bent, bent }),
          rooms: join(got.rooms).map((r, i) => Object.assign(r, { patio: open[i], from: r.first < 0 ? '' : clock(suns[r.first].from), to: r.first < 0 ? '' : clock(suns[r.last].to) })) };
      }
      if (kind === 'daylight') {
        const { windows, solids, ...glass } = await glassOf(id, bodies, v); const asked = /** @type {any} */ (rulesFor(kind)).values; const light0 = Object.assign({ factor: 1, share: null }, asked); // BBR gives a factor and no share: measured, not judged
        const light = await compute({ task: 'daylight', rooms: shapes, windows, solids, reflectance: REFLECTANCE, facade: facadeOf(v), limit: light0.factor }); const all = join(light.rooms); if (light0.counts) { const by = new Map(windows.map((w) => [w.id, w])); for (const r of all) /** @type {any} */ (r).counted = countedGlass(r, by, light0.counts); } const bent = light.opaque.length;
        return { kind, v, rooms: all, without, windows: windows.length - bent, own: glass.own, glass: Object.assign(glass, { panels: glass.panels - bent, bent }), units: daylightSum(all), least: light0.share, counts: light0.counts || null, opening: !!light0.opening, shaded: light0.counts ? all.filter((/** @type {any} */ r) => r.stay && (r.faces || []).some((/** @type {any} */ f) => f.shade > 0)).length : 0, factor: light0.factor, pane: light0.glass || null, atleast: light0.atleast || 0, mean: light0.mean || null, clear: light0.clear ? light0.clear / (num(v.tau) || 1) : null, work: !!light0.work, named: all.some((r) => r.stay) };
      }
      const got = join((await compute({ task: 'rooms', rooms: shapes })).rooms);
      if (kind === 'reverberation') {
        const alpha = { floor: num(v.alphaFloor), ceiling: num(v.alphaCeiling), wall: num(v.alphaWall), furniture: num(v.furniture) };
        // BBR 30 has times for the stairwells and corridors of apartment buildings alone (P-1589): those are told by the room's name.
        const times = /** @type {any} */ (rulesFor(kind)).values || {}; const least = (/** @type {any} */ r) => { const w = `${r.name} ${r.longName}`; return STAIRWELL.test(w) ? times.stairwell : CORRIDOR.test(w) ? times.corridor : undefined; };
        return { kind, v, without, halls: times.stairwell !== undefined, rooms: got.map((r) => { const most = least(r); return Object.assign(r, reverberation(/** @type {any} */ (r), alpha, num(v.target) === null && most ? most : num(v.target)), { most: most === undefined ? null : most }); }) };
      }
      // Pset_SpaceOccupancyRequirements, and Pset_SpaceThermalRequirements / Pset_SpaceHVACDesign, whose rates are air changes per hour.
      const said = await stated(id, ['OccupancyNumber', 'NaturalVentilationRate', 'MechanicalVentilationRate']);
      // What the air terminals of the room are designed for (P-3353), beside what it needs.
      const roomFlows = D.require('analysis/room-flows'); const flows = await roomFlows.read(id).catch((/** @type {any} */ err) => { D.log('building-analysis', err); return null; }); const own = flows ? roomFlows.sums(flows.terminals) : null;
      const least = v.use === 'dwelling' ? roomAir(got, /** @type {any} */ (rulesFor('air', v.use)).values) : new Map();
      return { kind, v, without, least: least.size, ends: own ? { n: /** @type {any} */ (flows).terminals.length, silent: own.silent, roomless: own.roomless } : null, rooms: got.map((r) => {
        const x = said.get(r.id) || {}; const { floor, volume } = /** @type {any} */ (r); const people = x.OccupancyNumber === undefined ? null : x.OccupancyNumber;
        const rate = x.NaturalVentilationRate === undefined && x.MechanicalVentilationRate === undefined ? null : (x.NaturalVentilationRate || 0) + (x.MechanicalVentilationRate || 0);
        const asked = airNeed(v.use, floor, people); const need = asked === null ? null : Math.max(asked, least.get(r.id) || 0); const air = (own && own.rooms.get(r.id)) || { supply: null, exhaust: null, transfer: null };
        return Object.assign(r, { supply: air.supply, over: air.supply === null || need === null ? null : air.supply - need, transfer: air.transfer }, { people, need, given: rate === null ? null : rate * volume / 3.6, changes: need === null || !(volume > 0) ? null : need * 3.6 / volume });
      }) };
    }

    async function heatOf(id, v) {
      const env = await energy.envelopeOf(id); const told = await number.kept(id); const c = await tables();
      const s = energy.summary(env, 'bfs2026', 'multi', num(told.bridges)); const typed = num(told.atemp);
      const area = typed === null ? (await areaMeasure.measure(id)).warm : typed;
      const place = c.dvut.find((p) => p[0] === v.place); const normal = place ? c.temperature[v.place] : null; const constant = Math.max(1, Math.min(30, Math.round(num(v.constant) || 1)));
      const indoor = num(v.indoor);
      const x = { ua: s.ua, bridges: s.bridges, area, airflow: num(v.airflow), recovery: num(v.recovery), leakage: num(v.leakage), gains: num(v.gains), indoor: indoor === null ? 21 : indoor, winter: place ? place[2 + constant] : null, months: normal ? normal.slice(2) : null };
      const missing = [s.ua > 0 ? '' : 'envelope', s.withoutU + s.withoutArea ? 'elements' : '', env.unknown ? 'unknown' : '', s.bridges === null ? 'bridges' : '', x.leakage === null ? 'leakage' : '', x.gains === null ? 'gains' : '', area > 0 ? '' : 'area', place ? '' : 'place'].filter(Boolean);
      return { kind: 'heat', v, input: x, constant, result: heating(x), missing, station: normal ? { name: normal[0], km: normal[1] } : null, elements: s.withoutU + s.withoutArea, rooms: [] };
    }

    async function solarOf(id, bytes, v) {
      const f = await design.facts(id); const c = await tables(); const north = await D.require('data/model-links').northOf(id, bytes);
      const bodies = await ifc.bodies(bytes, ['IFCROOF', 'IFCSLAB', 'IFCSLABSTANDARDCASE', 'IFCSLABELEMENTEDCASE', 'IFCCHIMNEY', 'IFCBUILDINGELEMENTPROXY', ...WINDOWS]);
      const isRoof = (b) => b.type === 'IFCROOF' || (b.type.startsWith('IFCSLAB') && (f.kinds.get(b.id) === 'roof' || /^IFCROOF$/i.test((f.rows.get(f.inside.get(b.id)) || {}).typ || '')));
      const got = await compute({ task: 'roofs', roofs: bodies.filter(isRoof), above: bodies.filter((b) => !isRoof(b)) });
      const place = c.dvut.find((p) => p[0] === v.place); const near = place ? nearest(c.radiation, place[1], place[2]) : null;
      const usable = (num(v.usable) || 0) / 100; const watts = num(v.modules) || 0; const ratio = num(v.ratio) || 0;
      const surfaces = got.surfaces.map((s) => {
        const bearing = s.tilt < 1 ? null : camera.bearingFromHeading(s.bearing, north); const row = f.rows.get(s.el) || {}; const kw = s.area * usable * watts / 1000;
        const sun = near && place ? tilted(place[1], near.station.slice(3), s.tilt, bearing === null ? 180 : bearing) : null;
        return { name: row.namn || '', storey: row.storey || '', area: s.area, tilt: s.tilt, bearing, kw, sun, year: sun === null ? null : sun * kw * ratio };
      });
      return { kind: 'solar', v, surfaces, north: north ? north.from : '', station: near ? { name: near.station[0], km: near.km } : null, rooms: [] };
    }

    // ---- what is shown ----
    /** @param {any} got run's answer @param {(key: string, p?: any) => string} t @returns {{columns: any[], rows: any[][]}} */
    function tableOf(got, t) {
      if (got.kind === 'cooling') return cooling.tableOf(got, t);
      const cols = (list) => list.map(([name, type]) => ({ name, type: type || 'number', label: t('banalys.col.' + name) }));
      const head = [['vaning', 'text'], ['namn', 'text'], ['langt_namn', 'text']]; const first = (r) => [r.storey, r.name, r.longName];
      if (got.kind === 'daylight') return { columns: cols(head.concat([['vistelserum', 'text'], ['golv_m2'], ['fonster'], ['glas_m2'], ...(got.counts ? [['glas_raknat_m2']] : []), ['df_medel'], ['df_median'], ['andel_ljus']])),
        rows: got.rooms.map((r) => [...first(r), t(r.stay ? 'common.yes' : 'common.no'), round(r.floor), r.windows, round(r.glass), ...(got.counts ? [round(r.counted, 2)] : []), round(r.mean, 2), round(r.median, 2), r.points ? round(r.share * 100, 0) : null]) };
      const wideOf = (/** @type {any} */ r) => { const w = got.widths.get(r.id); return [r.people, ...(w ? [got.names.get(w.id) || t(w.door ? 'banalys.wide.door' : 'banalys.wide.hall'), w.people || null, round(w.width, 2), round(w.need, 2), t('banalys.wide.' + w.verdict)] : [null, null, null, null, null])]; };
      if (got.kind === 'escape') return { columns: cols(head.concat([['golv_m2'], ['avstand_m'], ['nivaskillnad_m'], ['till', 'text'], ['langst_m'], ['bedomning', 'text'], ...(got.widths ? [['personer'], ['smalast', 'text'], ['genom'], ['bredd_m'], ['minst_m'], ['bredd', 'text']] : [])])),
        rows: got.rooms.map((r) => {
          // The storey's own exits; from another storey the way goes down a stair, which 7 kap. 16 § is about.
          const s = got.storeys.find((x) => x.name === r.storey); const own = !!s && !!s.from; const far = r.distance === undefined ? null : r.distance;
          return [...first(r), round(r.area), round(far), far === null ? null : round(r.level), r.from ? t('banalys.to.' + r.from) : '', own ? round(got.limit) : null,
            t('banalys.escape.' + (!own ? 'noexit' : far === null ? 'lost' : got.limit === null ? 'nolimit' : wayVerdict(r, got.limit, got.v.occupancy, got.way, got.steep))), ...(got.widths ? wideOf(r) : [])];
        }) };
      if (got.kind === 'air') return { columns: cols(head.concat([['golv_m2'], ['volym_m3'], ['personer'], ['behov_ls'], ['omsattning_h'], ['angivet_ls']], got.ends ? [['tilluft_ls'], ['tilluft_skillnad_ls'], ['overluft_ls']] : [])),
        rows: got.rooms.map((r) => [...first(r), round(r.floor), round(r.volume), r.people, round(r.need), round(r.changes, 2), round(r.given), ...(got.ends ? [round(r.supply), round(r.over), round(r.transfer)] : [])]) };
      if (got.kind === 'reverberation') return { columns: cols(head.concat([['golv_m2'], ['tak_m2'], ['vagg_m2'], ['volym_m3'], ['absorption_m2'], ['efterklang_s'], ['behov_absorption_m2']], got.halls ? [['hogst_s'], ['bedomning', 'text']] : [])),
        rows: got.rooms.map((r) => [...first(r), round(r.floor), round(r.ceiling), round(r.wall), round(r.volume), round(r.absorption), round(r.time, 2), round(r.need)]
          .concat(got.halls ? [r.most, r.most === null || r.time === null ? '' : t('banalys.time.' + (r.time > r.most + 1e-9 ? 'over' : 'within'))] : [])) };
      if (got.kind === 'sun') return { columns: cols(head.slice(1).concat([['soltimmar'], ['soltimmar_del'], ['sol_fran', 'text'], ['sol_till', 'text'], ['vaning', 'text'], ['slag', 'text'], ['fonster']])),
        rows: got.rooms.map((r) => [r.name, r.longName, round(r.half / 60), round(r.any / 60), r.from || null, r.to || null, r.storey, t(r.patio ? 'banalys.sun.patio' : 'banalys.sun.room'), r.windows]) };
      if (got.kind === 'solar') {
        const rows = got.surfaces.map((s) => [s.storey, s.name, round(s.area), round(s.tilt, 0), s.bearing === null ? null : round(s.bearing, 0), round(s.kw), round(s.sun, 0), round(s.year, 0)]);
        if (rows.length > 1) rows.push(['', t('areas.total'), round(sum(got.surfaces, (s) => s.area)), null, null, round(sum(got.surfaces, (s) => s.kw)), null, got.station ? round(sum(got.surfaces, (s) => s.year), 0) : null]);
        return { columns: cols([['vaning', 'text'], ['namn', 'text'], ['takyta_m2'], ['lutning'], ['riktning'], ['effekt_kw'], ['instralning'], ['el_kwh']]), rows };
      }
      const x = got.input; const r = got.result; const line = (key, value, unit, d = 1) => [t('banalys.heat.' + key), round(value, d), unit];
      return { columns: cols([['storhet', 'text'], ['varde'], ['enhet', 'text']]), rows: [line('ua', x.ua, 'W/K'), line('bridges', x.bridges, 'W/K'), line('air', r.air, 'W/K'), line('leak', x.leakage === null ? null : r.leak, 'W/K'), line('loss', r.loss, 'W/K'), line('area', x.area, 'm²'),
        line('winter', x.winter, '°C'), line('power', r.power, 'kW'), line('perArea', r.perArea, 'W/m²'), line('year', r.year, 'kWh', 0), line('yearPerArea', r.yearPerArea, 'kWh/m²', 0)] };
    }
    /**
     * The hours of sun in words: `lead` stands over the table, with what the person has to look at, and `rest` is how it is counted.
     * @param {any} got @param {(key: string, p?: any) => string} t @param {(n: any, d?: number) => string} n @returns {{lead: string, rest: string[]}}
     */
    function sunParts(got, t, n) {
      const v = got.v; const g = got.glass; const p = got.place; const up = n(got.up / 60);
      const lead = v.sunFrom || v.sunTo ? t('banalys.lead.sun.between', { day: v.sunDay, from: v.sunFrom || clock(0), to: v.sunTo || clock(1440), up }) : t('banalys.lead.sun', { day: v.sunDay, up });
      return { lead: [lead, g.shades ? t('banalys.shades', { n: g.shades }) : '', p.preset ? t('banalys.sun.preset') : ''].filter(Boolean).join(' '), rest: [t('banalys.note.sun'), t('model.sun.method.zone', { zone: Intl.DateTimeFormat().resolvedOptions().timeZone || '' }), t('banalys.north.' + (p.north === 'model' ? 'none' : p.north)),
        got.rooms.some((/** @type {any} */ r) => r.patio) ? '' : t('banalys.sun.nopatio'), g.unsaid ? t('banalys.glass.unsaid', { n: g.unsaid }) : '', g.guessed ? t('banalys.glass.guessed', { n: g.guessed }) : '', g.bent ? t('banalys.glass.bent', { n: g.bent }) : '', got.without ? t('banalys.noshape', { n: n(got.without) }) : '', t(country.is('SE') ? 'banalys.source.sun' : 'banalys.method.sun')].filter(Boolean) };
    }
    /**
     * The note in its pieces, in their order: what the table rests on, what is missing, and the source. `up`: it stands above the table, `short` in its place there. The rest is folded.
     * @param {any} got @param {(key: string, p?: any) => string} t @param {(n: any, d?: number) => string} n @returns {Array<{text: string, up?: boolean, short?: string}>}
     */
    function piecesOf(got, t, n) {
      const up = (/** @type {string} */ text, short = '') => ({ text, up: true, short });
      const v = got.v; const rules = got.rules || rulesFor(got.kind, useOf(got.kind, v)); const national = !rules ? country.is('SE') : !!rules.set && rules.set.country === 'SE';
      const older = !!rules && !!rules.set && rules.set.key === 'bbr'; // the edition the workspace has chosen for its older cases
      const limited = got.kind === 'escape' && !national && !!rules && !!rules.values && !!rules.values.escape; const land = limited ? '.' + String(rules.set.country).toLowerCase() + (rules.set.subject === 'work' ? '.work' : '') : '';
      const source = [limited && got.way ? '' : t((national ? 'banalys.source.' : 'banalys.method.') + got.kind + (national && older ? '.bbr' : '')), rules ? choice.basis(got.kind === 'escape' && rules.values && !rules.values.escape ? Object.assign({}, rules, { set: null }) : rules, subjectOf(got.kind, useOf(got.kind, v)), t) : ''].filter(Boolean).join(' '); const say = (/** @type {any[]} */ list) => list.map((x) => (typeof x === 'string' ? { text: x } : x)).filter((x) => x && x.text);
      const station = got.station ? t('banalys.station.' + got.kind, { station: got.station.name, km: n(got.station.km, 0) }) : '';
      if (got.kind === 'heat') return say([t('banalys.note.heat', { indoor: n(got.input.indoor), constant: n(got.constant) }), got.missing.length ? up(t('banalys.missing', { list: got.missing.map((m) => t('banalys.missing.' + m, { n: n(got.elements) })).join(', ') })) : '', station, source]);
      if (got.kind === 'solar') return !got.surfaces.length ? say([up(t('banalys.noroof'))]) : say([t('banalys.note.solar', { usable: n(num(v.usable)), modules: n(num(v.modules)), ratio: n(num(v.ratio), 2) }), (got.north || 'none') === 'none' ? up(t('banalys.north.none')) : t('banalys.north.' + got.north), up(station || t('banalys.noplace')), source]);
      if (got.kind === 'sun' && !got.place) return say([up(t('banalys.sun.noplace'))]);
      if (!got.rooms.length) return say([up(t('banalys.norooms'))]);
      const shape = got.without ? up(t('banalys.noshape', { n: n(got.without) })) : '';
      if (got.kind === 'daylight') {
        // A share of the floor in glass (P-1504), where the country asks for that: of the rooms people stay in.
        const stay = got.rooms.filter((/** @type {any} */ r) => r.stay && r.floor > 0);
        const dim = stay.filter((/** @type {any} */ r) => !(r.mean >= got.mean - 1e-6));
        const verdict = !got.windows ? t('banalys.nowindows') : !got.named ? t('banalys.nostay') : got.mean ? t('banalys.daylight.mean', { low: n(dim.length), n: n(stay.length), factor: n(got.mean), share: n(got.clear * 100, 0), both: n(dim.filter((/** @type {any} */ r) => r.glass < got.clear * r.floor - 1e-6).length) }) : got.pane ? t(got.opening ? 'banalys.daylight.pane.opening' : got.counts ? 'banalys.daylight.pane.counted' : got.work ? 'banalys.daylight.pane.work' : got.atleast ? 'banalys.daylight.pane.least' : 'banalys.daylight.pane', { area: n(got.atleast), low: n(stay.filter((/** @type {any} */ r) => (got.counts ? r.counted : r.glass) < Math.max(got.pane * r.floor, got.atleast) - 1e-6).length), n: n(stay.length), share: n(got.pane * 100, got.opening ? 1 : 0) }) : got.least === null || got.least === undefined ? t('banalys.daylight.measured', { list: got.units.map((u) => n(u.share * 100, 0) + ' %').join(', '), factor: n(got.factor, 2) }) : got.units.length === 1 ? t('banalys.daylight.one', { share: n(got.units[0].share * 100, 0), area: n(got.units[0].area) })
          : t('banalys.daylight.units', { low: n(got.units.filter((u) => u.share < got.least).length), n: n(got.units.length) });
        return say([up(verdict), got.counts ? t('banalys.daylight.counts', { shaded: n(got.shaded) }) : '', t('banalys.note.daylight', { facade: n(facadeOf(v), 2), tau: n(num(v.tau), 2), glazing: n(num(v.glazing), 2), own: n(got.own), windows: n(got.glass.count) }), got.glass.doors + got.glass.panels ? t('banalys.glass.more', { doors: got.glass.doors, panels: got.glass.panels }) : '',
          got.glass.guessed ? t('banalys.glass.guessed', { n: got.glass.guessed }) : '', got.glass.unsaid ? t('banalys.glass.unsaid', { n: got.glass.unsaid }) : '', got.glass.bent ? t('banalys.glass.bent', { n: got.glass.bent }) : '', got.glass.shades ? t('banalys.shades', { n: got.glass.shades }) : '', shape, source]);
      }
      if (got.kind === 'sun') {
        const part = sunParts(got, t, n); return say([up(part.lead), ...part.rest]);
      }
      if (got.kind === 'escape') {
        const none = got.storeys.filter((s) => !s.from);
        return say([got.assumed ? up(t('banalys.escape.assumed', { storey: got.assumed })) : '', none.length ? up(t(national ? 'banalys.escape.storeys' : 'banalys.escape.storeys.plain', { names: none.map((s) => s.name).join(', ') }), t('banalys.escape.bare', { names: none.map((s) => s.name).join(', ') })) : '', t('banalys.note.escape'), got.limit === null ? up(t('ways.nojudge')) : up(t(got.way ? 'banalys.escape.limit' + land : got.steep === 1 ? 'banalys.escape.limit.along' : 'banalys.escape.limit', { limit: n(got.limit) }), t('banalys.escape.most', { limit: n(got.limit) })), got.widths ? t('banalys.wide.note') : '', got.silent ? up(t('banalys.wide.silent', { n: n(got.silent) })) : '', shape, source]);
      }
      if (got.kind === 'air') {
        const silent = got.rooms.filter((r) => r.people === null).length; const ends = got.ends ? [t('banalys.air.ends'), got.ends.silent ? up(t('banalys.air.ends.silent', { n: n(got.ends.silent) }), t('banalys.air.ends.silent.short', { n: n(got.ends.silent) })) : '', got.ends.roomless ? up(t('banalys.air.ends.roomless', { n: n(got.ends.roomless) })) : '', national ? t('banalys.air.ends.law') : ''] : [];
        if (got.rooms.every((r) => r.need === null) && rules && !rules.values) return say([up(t('banalys.air.measured', { area: n(sum(got.rooms, (r) => r.floor)), volume: n(sum(got.rooms, (r) => r.volume)) })), ...ends, t('banalys.note.air'), shape, source]);
        return say([up(t('banalys.air.total.' + v.use, { need: n(sum(got.rooms, (r) => r.need)), area: n(sum(got.rooms, (r) => r.floor)) })), silent ? up(t('banalys.nopeople.' + v.use, { n: n(silent) }), v.use === 'dwelling' ? t('banalys.nopeople.short', { n: n(silent) }) : '') : '', v.use === 'dwelling' && rules && rules.values && rules.values.unit ? t('banalys.air.unit', { flow: n(rules.values.unit) }) : '', got.least && rules && rules.values && rules.values.room ? t('banalys.air.rooms', { n: n(got.least), room: n(rules.values.room), bed: n(rules.values.bed), large: n(rules.values.large) }) : '', ...ends, t('banalys.note.air'), shape, source]);
      }
      const halls = got.halls ? got.rooms.filter((/** @type {any} */ r) => r.most !== null) : []; const timed = halls.filter((/** @type {any} */ r) => r.time !== null);
      const judged = !got.halls ? [] : !halls.length ? [up(t('banalys.halls.none'))] : [timed.length ? up(t('banalys.halls', { over: n(timed.filter((/** @type {any} */ r) => r.time > r.most + 1e-9).length), n: n(timed.length) })) : '', halls.length > timed.length ? up(t('banalys.halls.open', { n: n(halls.length - timed.length) })) : '', t('banalys.halls.only')];
      return say([...judged, [v.alphaFloor, v.alphaCeiling, v.alphaWall].some((x) => num(x) === null) ? up(t('banalys.noalpha')) : '', num(v.target) === null ? '' : t('banalys.note.reverberation', { target: n(num(v.target), 2) }), shape, source]);
    }
    /** All of the note in one text. @param {any} got @param {(key: string, p?: any) => string} t @param {(n: any, d?: number) => string} n @returns {string} */
    const noteOf = (got, t, n) => (got.kind === 'cooling' ? cooling.partsOf(got, t, n).all : piecesOf(got, t, n).map((x) => x.text).join(' '));
    /**
     * The note as it is shown: the result and what is missing above the table, and how it is counted folded under *Så är det räknat*. What is said shorter above is whole there.
     * @param {any} got @param {(key: string, p?: any) => string} t @param {(n: any, d?: number) => string} n @returns {{lead: string, rest: string[]}}
     */
    function partsOf(got, t, n) {
      if (got.kind === 'cooling') return cooling.partsOf(got, t, n); const all = piecesOf(got, t, n); if (!all.some((x) => x.up) && all.length) all[0].up = true;
      return { lead: all.filter((x) => x.up).map((x) => x.short || x.text).join(' '), rest: all.filter((x) => !x.up || x.short).map((x) => x.text) };
    }
    /** The occupancy classes of the rules in effect; none where the app holds no rules for escape in the country. */
    const occupancies = () => Object.keys((escapeRules() || {}).escape || {}).sort().concat(Object.keys(workClasses()));
    /** Whether the rules in effect lengthen the way where there are sprinklers. */
    const sprinklers = () => !!(escapeRules() || {}).sprinkler;
    return { subjectOf, useOf, occupancies, sprinklers, ownTarget, KINDS, DEFAULTS, OCCUPANCY: Object.keys(FIRE.escape).sort(), tables, kept, keep, daylightSum, facadeOf, escapeLimit, byProtection, wayVerdict, airNeed, roomAir, countedGlass, reverberation, heating, tilted, nearest, sunsOf, run, tableOf, noteOf, partsOf, sunParts, widthFor, widthsOf, NAMES: { PATIO, STAIRWELL, CORRIDOR } };
  });
})();
