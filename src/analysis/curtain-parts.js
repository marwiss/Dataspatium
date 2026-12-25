// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What the outer curtain walls of a model are made of and how they stand (P-1641): Denmark holds the insulated panels of a glazed
 * facade to a U-value of their own (BR18 annex 2 table 1, in the middle of the panel) and a glazed roof to another balance than a
 * facade (§ 258). A panel is an IfcPlate that the curtain wall is aggregated of, and insulated when its material is not glass; U is
 * Pset_PlateCommon.ThermalTransmittance. The slope is that of the bodies: their side area over their plan area. One nearer flat than
 * upright is a roof, one leaning at most fifteen degrees from upright a facade, and what lies between is for the person to say, since
 * the act draws no line. A curtain wall without a body of its own has the area of its panes and panels, one side of each (P-1905): the
 * frame's visible faces are not in it, and with a pane that is not drawn the area is not told.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/curtain-parts', ['data/datasets', 'analysis/schedule', 'viz/model-draw'], (datasets, schedule, draw) => {
    const GLASS = /gla[sz](?!s?[ -]?(fib|ull|wool))/i; const FLAT = 45; const UPRIGHT = 75;
    /** @param {number} side @param {number} plan m² @returns {number|null} degrees from the ground's plane */
    const slope = (side, plan) => (side > 0 || plan > 0 ? Math.atan2(side, plan) * 180 / Math.PI : null);
    /** true a roof, false a facade, null for the person to say; without a body it is taken for a facade. @param {number|null} tilt */
    const isRoof = (tilt) => (tilt === null || tilt >= UPRIGHT ? false : tilt <= FLAT ? true : null);

    /** @param {string} id the model dataset @param {number[]} walls the curtain walls asked about
     * @returns {Promise<{tilt: Map<number, number|null>, area: Map<number, number>, closed: Array<{id: number, name: string, wall: number, u: number|null}>, plain: number}>} `plain`: panels without a material, taken for glass */
    async function partsOf(id, walls) {
      const out = { tilt: /** @type {Map<number, number|null>} */ (new Map()), area: /** @type {Map<number, number>} */ (new Map()), closed: /** @type {any[]} */ ([]), plain: 0 }; if (!walls.length) return out;
      const { engine } = await datasets.ensureOpen(id); const query = async (sql) => { try { const r = await engine.exec(sql); return r[0] ? r[0].values : []; } catch (_e) { return []; } };
      const ref = (x) => (x && x.r !== undefined ? Number(x.r) : 0); const asked = new Set(walls); const within = new Map();
      for (const [text] of await query("select attribut from _entities where upper(typ) = 'IFCRELAGGREGATES'")) { const a = schedule.argsOf(String(text || '')); if (asked.has(ref(a[4]))) for (const x of [a[5]].flat()) within.set(ref(x), ref(a[4])); }
      const list = [...within.keys()].join(',') || '-1'; const u = new Map();
      for (const [eid, value, n] of await query(`select id, varde, tal from _properties where namn = 'ThermalTransmittance' and uppsattning = 'Pset_PlateCommon' and id in (${list}) order by coalesce(kalla, '') = 'typ' desc`)) { const x = Number(n === null || n === '' ? value : n); if (x > 0) u.set(Number(eid), x); }
      const plates = new Set();
      for (const [eid, name, material] of await query(`select id, namn, material from data where upper(typ) in ('IFCPLATE', 'IFCPLATESTANDARDCASE') and id in (${list}) order by id`)) {
        plates.add(Number(eid)); if (!material) out.plain++; else if (!GLASS.test(String(material))) out.closed.push({ id: Number(eid), name: String(name || ''), wall: within.get(Number(eid)), u: u.has(Number(eid)) ? u.get(Number(eid)) : null });
      }
      let stats = new Map(); try { stats = (await draw.meshesOf(id)).stats; } catch (err) { D.log('energy', err); }
      for (const wall of walls) {
        const panes = [...plates].filter((e) => within.get(e) === wall); const of = panes.filter((e) => stats.has(e)); const all = (of.length ? of : [wall]).map((e) => stats.get(e)).filter(Boolean); const sum = (k) => all.reduce((s, x) => s + (x[k] || 0), 0);
        out.tilt.set(wall, slope(sum('side'), sum('plan')));
        // A thin plate's side area and plan area are its one side's two projections, whatever its slope.
        if (of.length && of.length === panes.length) out.area.set(wall, of.reduce((s, e) => { const x = stats.get(e); return s + Math.hypot(x.side || 0, x.plan || 0); }, 0));
      }
      return out;
    }
    /** The insulated panels against their limit. @param {Array<{u: number|null}>} closed @param {number} limit W/m²K @returns {{n: number, over: number, open: number, state: 'over'|'open'|'within'}} */
    function judge(closed, limit) { const over = closed.filter((x) => x.u !== null && x.u > limit + 1e-9).length; const open = closed.filter((x) => x.u === null).length; return { n: closed.length, over, open, state: over ? 'over' : open ? 'open' : 'within' }; }
    return { slope, isRoof, partsOf, judge };
  });
})();
