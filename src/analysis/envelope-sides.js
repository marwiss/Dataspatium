// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What lies on both sides of the envelope's parts, for the acts that go by it (P-2772; Germany's GModG annexes 1, 3 and 7): whether a wall
 * or a floor stands against the ground, and how warm the rooms inside it are.
 * - The ground: IfcRelSpaceBoundary says EXTERNAL_EARTH, a slab is a BASESLAB, or the body stands under the height the person writes. A wall
 *   that stands in both is divided by the area of its upright faces under that height, so that its windows do not count.
 * - The warmth: the lowest temperature a room is meant for (analysis/area-measure TEMPERATURE), 19 °C and more, 12 to under 19, and under 12.
 *   A part belongs to the rooms its space boundaries name; a window or a door without one to those of the wall it stands in.
 * - The unheated rooms: under 12 °C. A wall, a floor or a door between such a room and a warmer one is a part of the envelope (annexes 1, 3 and 7), told by its space boundaries on both sides; what
 *   encloses only such rooms is none.
 * Pure but for `divide`.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/envelope-sides', ['data/datasets', 'analysis/schedule', 'analysis/area-measure', 'viz/model-draw', 'platform/turns'], (datasets, schedule, areaMeasure, draw, turns) => {
    /** Less than this share of a wall on one side of the ground's height is none: a plinth or a rounding. */
    const SOME = 0.02;
    /** A face leaning less than this from upright counts as one of a wall's sides (the cosine of its normal's angle from the plumb line). */
    const LEAN = 0.5;
    const ref = (/** @type {any} */ x) => (x && x.r !== undefined ? Number(x.r) : 0);
    const zoneOf = (/** @type {number} */ c) => (c >= 19 ? 'warm' : c >= 12 ? 'mild' : 'low');

    /** The area of a triangle and how much of it lies under a height. @param {number[]} y the corners' heights @param {number} area @param {number} level @returns {number} */
    function under(y, area, level) {
      const [a, b, c] = y.slice().sort((p, q) => p - q); if (level <= a) return 0; if (level >= c) return area;
      return level < b ? area * (level - a) ** 2 / ((b - a) * (c - a)) : area * (1 - (c - level) ** 2 / ((c - b) * (c - a)));
    }
    /** The share of an element's upright faces that lies under a height; null without a body. @param {any} meshes viz/model-draw's @param {number} id @param {number} level m @returns {number|null} */
    function shareUnder(meshes, id, level) {
      const at = meshes.byElement.get(id) || []; let all = 0; let low = 0;
      for (let k = 0; k < at.length; k += 3) {
        const b = meshes.batches[at[k]]; if (!b || b.points) continue; const p = b.positions; const up = b.origin ? b.origin[1] : 0;
        for (let i = at[k + 1]; i < at[k + 1] + at[k + 2]; i += 3) {
          const [o, q, r] = [b.index[i] * 3, b.index[i + 1] * 3, b.index[i + 2] * 3]; const u = [p[q] - p[o], p[q + 1] - p[o + 1], p[q + 2] - p[o + 2]]; const v = [p[r] - p[o], p[r + 1] - p[o + 1], p[r + 2] - p[o + 2]];
          const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; const size = Math.hypot(n[0], n[1], n[2]); if (!size || Math.abs(n[1]) / size > LEAN) continue;
          all += size / 2; low += under([p[o + 1] + up, p[q + 1] + up, p[r + 1] + up], size / 2, level);
        }
      }
      return all ? low / all : null;
    }

    /**
     * The parts by what lies against them. @param {any[]} elements energy.envelopeOf's @param {{earth?: Set<number>, air?: Set<number>, base?: Set<number>, share?: (id: number) => number|null, bottom?: (id: number) => number|null, level?: number|null}} known
     * `earth` and `air`: whose boundaries say ground and open air, `base`: base slabs, `share`: of a wall under the ground's height, `bottom`: a floor's lowest point
     * @returns {{elements: any[], ground: number, divided: number, unsure: number}} `unsure`: stand in both, and nothing says how much
     */
    function against(elements, known) {
      const { earth = new Set(), air = new Set(), base = new Set(), share = () => null, bottom = () => null, level = null } = known; const out = []; let ground = 0; let divided = 0; let unsure = 0;
      for (const e of elements) {
        if (e.part === 'floor') { const low = level === null ? null : bottom(e.id); const down = base.has(e.id) || (earth.has(e.id) && !air.has(e.id)) || (low !== null && level !== null && low < level - 0.02); if (down) ground++; out.push(down ? Object.assign({}, e, { part: 'groundfloor' }) : e); continue; }
        if (e.part !== 'wall') { out.push(e); continue; }
        const s = level === null ? null : share(e.id); const part = s === null ? (earth.has(e.id) ? (air.has(e.id) ? null : 1) : 0) : s < SOME ? 0 : s > 1 - SOME ? 1 : s;
        if (part === null) { unsure++; out.push(Object.assign({}, e, { both: true })); } else if (part === 0) out.push(e); else if (part === 1) { ground++; out.push(Object.assign({}, e, { part: 'groundwall' })); } else {
          ground++; divided++; const of = (/** @type {number} */ x) => (e.area === null ? null : e.area * x); out.push(Object.assign({}, e, { area: of(1 - part) }), Object.assign({}, e, { part: 'groundwall', area: of(part) }));
        }
      }
      return { elements: out, ground, divided, unsure };
    }
    /**
     * The parts by the rooms they enclose: `zone` 'warm', 'mild', 'low', or '' where the rooms differ or none says. Nothing when the rooms that say are all of a kind.
     * @param {any[]} elements @param {Map<number, Set<number>>} rooms element -> its spaces @param {Map<number, number>} temps space -> °C @param {Map<number, number>} host window or door -> its wall
     * @returns {{elements: any[], zones: {warm: number, mild: number, low: number, unsure: number}|null, only: string}} `only`: the one kind there is
     */
    function byWarmth(elements, rooms, temps, host) {
      const kinds = new Set([...temps.values()].map(zoneOf)); if (kinds.size < 2) return { elements, zones: null, only: [...kinds][0] || '' };
      const zones = { warm: 0, mild: 0, low: 0, unsure: 0 }; const list = elements.map((e) => {
        const own = rooms.get(e.id) || rooms.get(host.get(e.id) || 0) || new Set(); const here = new Set([...own].map((s) => (temps.has(s) ? zoneOf(/** @type {number} */ (temps.get(s))) : ''))); const zone = here.size === 1 ? /** @type {'warm'} */ ([...here][0]) : '';
        zones[zone || 'unsure']++; return Object.assign({}, e, { zone });
      });
      return { elements: list, zones, only: '' };
    }

    /**
     * The parts between a room under 12 °C and a warmer one. One that borders on more rooms than two, or on one that says no temperature, may lie between them with a share of its area: `loose`.
     * @param {any[]} elements @param {Map<number, Set<number>>} rooms element -> its spaces @param {Map<number, number>} temps @param {Map<number, number>} host @param {Set<number>} out those with open air or the ground on a side
     * @returns {{parts: any[], ids: Set<number>, odd: number}} the parts as 'innerwall', 'innerfloor' and 'innerdoor'; `odd`: glass between such rooms, which the act has no figure for
     */
    function between(elements, rooms, temps, host, out) {
      const parts = []; const ids = new Set(); let odd = 0; const KINDS = /** @type {Record<string, string>} */ ({ wall: 'innerwall', floor: 'innerfloor', door: 'innerdoor' });
      for (const e of elements) {
        const at = rooms.has(e.id) ? e.id : host.get(e.id) || 0; const own = [...(rooms.get(at) || [])]; if (own.length < 2 || out.has(at) || out.has(e.id)) continue;
        const here = own.map((s) => (temps.has(s) ? zoneOf(/** @type {number} */ (temps.get(s))) : '')); const warm = new Set(here.filter((z) => z && z !== 'low')); if (!here.includes('low') || !warm.size) continue;
        ids.add(e.id); if (!KINDS[e.part]) { odd++; continue; }
        parts.push(Object.assign({}, e, { part: KINDS[e.part], external: 'inner', zone: warm.size === 1 && !here.includes('') ? [...warm][0] : '', loose: own.length > 2 }));
      }
      return { parts, ids, odd };
    }
    /**
     * An envelope with its walls divided at the ground and its parts told by the rooms' warmth. @param {string} id the model dataset @param {any} env energy.envelopeOf's
     * @param {number|null} level the ground's height at the house in the model's own heights, m @returns {Promise<any>} env with `sides` and `zones`
     */
    async function divide(id, env, level) {
      if (!env.elements.length) return env; const { engine } = await datasets.ensureOpen(id); const pace = turns.pace(turns.SHORT); const rows = async (/** @type {string} */ sql) => { try { const r = await engine.exec(sql); return r[0] ? r[0].values : []; } catch (_e) { return []; } };
      const earth = new Set(); const air = new Set(); const base = new Set(); const rooms = new Map(); const spaces = new Set((await rows("select id from _entities where upper(typ) = 'IFCSPACE'")).map((/** @type {any[]} */ r) => Number(r[0])));
      for (const [text] of await rows("select attribut from _entities where upper(typ) like 'IFCRELSPACEBOUNDARY%'")) {
        if (pace.due()) await pace.rest(); const a = schedule.argsOf(String(text || '')); const [space, e] = [ref(a[4]), ref(a[5])]; if (!e) continue; const side = String((a[8] && a[8].e) || '').toUpperCase(); if (side === 'EXTERNAL_EARTH') earth.add(e); else if (side === 'EXTERNAL') air.add(e);
        if (spaces.has(space)) rooms.set(e, (rooms.get(e) || new Set()).add(space));
      }
      const floors = env.elements.filter((/** @type {any} */ e) => e.part === 'floor').map((/** @type {any} */ e) => e.id);
      for (const [eid, text] of await rows(`select id, attribut from _entities where id in (${floors.join(',') || '-1'})`)) if (String((schedule.argsOf(String(text || ''))[8] || {}).e || '').toUpperCase() === 'BASESLAB') base.add(Number(eid));
      const temps = new Map(); const rank = new Map(); const names = areaMeasure.TEMPERATURE;
      for (const [eid, name, value, number] of await rows(`select id, namn, varde, tal from _properties where namn in (${names.map((/** @type {string} */ n) => `'${n}'`).join(',')}) and uppsattning like 'Pset_Space%'`)) {
        const c = areaMeasure.celsius(number, value); const k = names.indexOf(String(name)); if (c !== null && spaces.has(Number(eid)) && (!rank.has(Number(eid)) || k < rank.get(Number(eid)))) { temps.set(Number(eid), c); rank.set(Number(eid), k); }
      }
      const cut = new Map(); const host = new Map(); const pairs = async (/** @type {string} */ cls) => (await rows(`select attribut from _entities where upper(typ) = '${cls}'`)).map(([text]) => schedule.argsOf(String(text || ''))).map((/** @type {any[]} */ a) => [ref(a[4]), ref(a[5])]);
      if (temps.size) { for (const [e, opening] of await pairs('IFCRELVOIDSELEMENT')) cut.set(opening, e); for (const [opening, e] of await pairs('IFCRELFILLSELEMENT')) if (cut.has(opening)) host.set(e, cut.get(opening)); }
      /** @type {any} */ let meshes = null; if (level !== null) try { meshes = await draw.meshesOf(id); } catch (err) { D.log('energy', err); }
      // What lies between a heated room and an unheated one joins the envelope, and what encloses only unheated rooms leaves it.
      const mid = between(env.elements.concat(env.inside || []), rooms, temps, host, new Set([...earth, ...air])); let hollow = 0;
      for (const e of mid.parts) if (e.area === null) { if (!meshes) try { meshes = await draw.meshesOf(id); } catch (err) { D.log('energy', err); break; } const s = meshes.stats.get(e.id); const v = s ? (e.part === 'innerfloor' ? s.plan : s.side) : null; if (v > 0) { e.area = v; e.areaFrom = 'geometry'; } }
      const got = against(env.elements.filter((/** @type {any} */ e) => !mid.ids.has(e.id)), { earth, air, base, level: meshes && level !== null ? level : null, share: (e) => shareUnder(meshes, e, /** @type {number} */ (level)), bottom: (e) => { const s = meshes.stats.get(e); return s ? s.min[1] : null; } });
      const warm = byWarmth(got.elements, rooms, temps, host);
      const list = warm.zones ? warm.elements.filter((/** @type {any} */ e) => { if (e.zone !== 'low') return true; hollow++; return false; }) : warm.elements; const zones = warm.zones; if (zones) for (const e of mid.parts) zones[/** @type {'warm'} */ (e.zone) || 'unsure']++;
      return Object.assign({}, env, { elements: list.concat(mid.parts), unknown: env.unknown - (env.unsaid || []).filter((/** @type {number} */ e) => mid.ids.has(e)).length, sides: { ground: got.ground, divided: got.divided, unsure: got.unsure, level: meshes && level !== null ? level : null },
        zones, only: warm.only, inner: temps.size ? { parts: mid.parts.length, loose: mid.parts.filter((e) => e.loose).length, odd: mid.odd, hollow } : null });
    }
    return { zoneOf, under, shareUnder, against, byWarmth, between, divide };
  });
})();
