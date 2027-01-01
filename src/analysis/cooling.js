// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The cooling need of each room hour by hour through one chosen day (Kylbehov in Byggnadsanalys, P-1614): a plain heat balance of what
 * people, lighting and equipment give, the sun through the glass, the heat through windows, outer walls, doors and roofs, and the air.
 * An estimate for early stages, never a dimensioning. The sun's heat is held back by the walls and slabs whose build-up the model tells of, or by what the
 * person says the room holds (P-1719, analysis/heat-storage); without either it is a load the hour it comes in, as the heat of people, lighting and equipment always is.
 * The heat through an outer wall, a door or a roof comes as late as its layers make it (P-1811), and at once where the model tells of none.
 * The sun also warms the walls, doors and roofs from outside (P-1853, analysis/sun-skin), where the model or the person says how much of it they take up.
 * Not counted: moisture, leakage, what the roofs send out to the night sky, floors to the ground and heat between rooms.
 *
 * No figure is preset. What the model says goes first and the person's fields, with their sources, fill in the rest; what neither
 * says is listed for the room, and so is a window without a shape: at the room whose boundary it is, else at every room that could hold it. The need is then "at least" when everything missing could only add to it at the hour of the peak, else
 * open. No country's figure is a rule here, so nothing is judged (data/rulesets has none for it).
 *
 * Where the standard keeps it (the property set templates of IFC2X3, IFC4 and IFC4X3):
 * - persons: Pset_SpaceOccupancyRequirements OccupancyNumberPeak, OccupancyNumber, AreaPerOccupant (all three schemas), read;
 * - heat per source: Pset_SpaceThermalLoad People, Lighting and EquipmentSensible (IFC4, IFC4X3), read. Its AirExchangeRate,
 *   DryBulbTemperature and RelativeHumidity are typed as powers in the standard and say nothing certain: not used. IFC2X3 has
 *   IfcSpaceThermalLoadProperties instead, one for each load: the SENSIBLE and RADIANT of people, lighting and equipment are read and added up.
 *   One with a time series, a share of use (whose meaning the standard leaves to the source), a loss or no known type leaves that heat of the
 *   room to the fields. LATENT is moisture; the sources of air, temperature and humidity are powers here too: not used;
 * - lighting and equipment per m²: Pset_ThermalLoadDesignCriteria (IFC2X3, IFC4) and Pset_ThermalLoad (IFC4X3), LightingLoadIntensity and
 *   ReceptacleLoadIntensity on the room, its zone, storey or building, read. Their diversities are for sums over rooms: not used;
 * - the warmest the room may be: Pset_SpaceThermalRequirements SpaceTemperatureSummerMax, SpaceTemperatureMax (IFC2X3, IFC4) and
 *   Pset_SpaceHVACDesign TemperatureSummerMax, TemperatureMax (IFC4X3), on the room or its zone, read;
 * - outdoor air: VentilationAirFlowrate of Pset_SpaceThermalDesign (IFC2X3, IFC4), VentilationDesignAirFlow of
 *   Pset_SpaceAirHandlingDimensioning (IFC4X3), else the air changes of the requirement sets, read as Ventilation in the same tool does;
 * - the design day: Pset_OutsideDesignCriteria CoolingDryBulb, CoolingDesignDay and WeatherDataStation on the building, read;
 * - the glass: SolarHeatGainTransmittance of Pset_DoorWindowGlazingType, the whole of the sun's heat that comes in, read.
 *   SolarTransmittance is only what goes straight through, ShadingCoefficient a ratio to another glass, and ThermalTransmittanceSummer
 *   the glass without its frame: not used. A plate of a curtain wall has no place for the factor, so the field is used for it;
 * - the share of glass and the U-value: GlazingAreaFraction and ThermalTransmittance of the element's Pset_*Common, read;
 * - lighting levels (Pset_SpaceLightingRequirements, Pset_SpaceLightingDesign) are in lux and give no heat: not used;
 * - the result: TotalSensibleHeatGain and CoolingDryBulb of Pset_SpaceThermalDesign (IFC2X3, IFC4), SensibleHeatGain and CoolingDryBulb of
 *   Pset_SpaceAirHandlingDimensioning (IFC4X3), "at the peak cooling conditions": written as steps when the person asks, for the rooms
 *   where nothing is missing. TotalHeatGain and TotalCoolingLoad hold the moisture too: never written.
 *
 * The sun under a clear sky is ESRA's (Rigollier, Bauer and Wald 2000, with Kasten's optical depth 1996) from a Linke turbidity; the
 * diffuse part comes evenly from the sky and the ground sends a fifth back (Liu and Jordan 1963). A g-value is the same at every angle.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/cooling', ['data/datasets', 'data/model', 'engines/ifc-said', 'analysis/areas', 'analysis/energy', 'analysis/energy-number', 'analysis/building-model', 'analysis/heat-storage', 'analysis/sun-skin', 'analysis/schedule', 'data/model-basis', 'data/step-pick', 'data/sun'],
    (datasets, model, ifc, areas, energy, number, shared, storage, sunSkin, schedule, basis, stepPick, sunAt) => {
    const { num } = number; const { AIR, WINDOWS, SOLIDS, rowsOf } = shared;
    /** What the person may say; '' is not told. */
    const DEFAULTS = { coolBy: 'rooms', coolDay: '', coolOut: '', coolSwing: '', coolTurbid: '', coolWeather: '', coolIn: '', coolPerson: '', coolSpace: '', coolLight: '', coolEquip: '', coolFrom: '', coolTo: '', coolGains: '',
      coolG: '', coolGlass: '', coolU: '', coolBlind: '', coolAir: '', coolSupply: '', coolMass: '', coolMassFrom: '', coolAbsorb: '', coolFilm: '', coolSkinFrom: '' };
    const RAD = Math.PI / 180; const GROUND = 0.2; const HOURS = Array.from({ length: 24 }, (_x, h) => h);
    const LOADS = ['people', 'light', 'equip', 'sun', 'trans', 'air'];
    const round = (v, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v * 10 ** d) / 10 ** d : null);

    // ---- the arithmetic ----
    /**
     * The sun under a clear sky, in W/m²: straight from it, on a surface that faces it, and from the sky on a level surface.
     * @param {number} sine of the sun's height @param {number} day of the year @param {number} turbidity Linke's
     */
    function clearSky(sine, day, turbidity) {
      if (!(sine > 0)) return { beam: 0, diffuse: 0 };
      const out = 1367 * (1 + 0.03344 * Math.cos(2 * Math.PI * day / 365.25 - 0.048869)); const T = turbidity;
      const m = 1 / (sine + 0.50572 * (Math.asin(Math.min(1, sine)) / RAD + 6.07995) ** -1.6364);
      const depth = m <= 20 ? 1 / (6.6296 + 1.7513 * m - 0.1202 * m ** 2 + 0.0065 * m ** 3 - 0.00013 * m ** 4) : 1 / (10.4 + 0.718 * m);
      const through = -0.015843 + 0.030543 * T + 0.0003797 * T * T; let a = 0.26463 - 0.061581 * T + 0.0031408 * T * T; if (a * through < 0.002) a = 0.002 / through;
      return { beam: out * Math.exp(-0.8662 * T * m * depth), diffuse: Math.max(0, out * through * (a + (2.0402 + 0.018945 * T - 0.011161 * T * T) * sine + (-1.3025 + 0.039231 * T + 0.0085079 * T * T) * sine * sine)) };
    }
    /**
     * The sun's power on a pane per m² and hour of the day. @param {{up: number, sky: number, on: number[]}} pane analysis/room-core's @param {Array<{v: number[], m: number, from: number}>} suns @param {number} day of the year @param {number} turbidity
     * @returns {number[]}
     */
    function onPane(pane, suns, day, turbidity) {
      const out = HOURS.map(() => 0);
      suns.forEach((s, k) => { const { beam, diffuse } = clearSky(s.v[2], day, turbidity); out[Math.floor(s.from / 60)] += s.m / 60 * (beam * pane.on[k] + diffuse * pane.sky * (1 + pane.up) / 2 + (beam * s.v[2] + diffuse) * GROUND * (1 - pane.up) / 2); });
      return out;
    }
    /** The outdoor temperature of each hour: a cosine with its top at three in the afternoon. @param {number} top @param {number} swing between the day's warmest and coldest */
    const outdoors = (top, swing) => HOURS.map((h) => top - swing / 2 * (1 - Math.cos(2 * Math.PI * (h + 0.5 - 15) / 24)));
    /** How much of each hour lies between two times ('07:00'); all of it without them. @param {string} from @param {string} to */
    function within(from, to) {
      const at = (x, d) => { const m = /^(\d\d?):(\d\d)/.exec(String(x || '')); return m ? Number(m[1]) * 60 + Number(m[2]) : d; }; const a = at(from, 0); const b = at(to, 1440);
      const share = (h, lo, hi) => Math.max(0, Math.min(hi, h * 60 + 60) - Math.max(lo, h * 60)) / 60;
      return HOURS.map((h) => (b > a ? share(h, a, b) : share(h, a, 1440) + share(h, 0, b)));
    }
    /**
     * A room's balance. @param {{people: number|null, light: number|null, equip: number|null, on: number[], indoor: number|null, outdoor: number[]|null, panes: Array<{area: number, glass: number|null, g: number|null, u: number|null, sun: number[]|null}>,
     *   skin: Array<{area: number, u: number|null, unsaid?: boolean, late?: number[]|null, heat?: number[]|null, lack?: string}>, airflow: number|null, supply: number|null, blind: number|null, unmet?: string, shares?: number[]|null, formless?: number, perhaps?: number}} x W, °C, m², l/s; `sun` W/m² per hour; unmet: which figure of the persons is lacking; shares: how the sun's heat comes back from the surfaces (analysis/heat-storage), at once without them; formless: windows the model bounds the room with that have no shape; perhaps: those that could be the room's; late: how the outdoor temperature comes through (heat-storage's delayOf), at once without it; heat: what the sun gives the outside of the part, as K that its air would be warmer, per hour (P-1853); lack: which figure of that is not told
     * @returns {{hours: Array<Record<string, number>>, hour: number, need: number, verdict: 'whole'|'least'|'open', missing: Array<{key: string, n: number}>}}
     */
    function balance(x) {
      const missing = new Map(); const lack = (key) => missing.set(key, (missing.get(key) || 0) + 1);
      if (x.people === null) lack(x.unmet || 'people'); if (x.light === null) lack('light'); if (x.equip === null) lack('equip'); if (x.airflow === null) lack('air');
      let ua = 0;
      for (const p of x.panes) { if (p.sun === null) missing.set('weather', 1); if (p.g === null) lack('g'); if (p.glass === null) lack('glass'); if (p.u === null) lack('u'); else ua += p.u * p.area; }
      for (const s of x.skin) { if (s.unsaid) lack('external'); if (s.u === null) lack('skin'); else if (!s.late) ua += s.u * s.area; if (s.lack === 'absorb') lack('absorb'); else if (s.lack) missing.set(s.lack, 1); }
      if (x.formless) missing.set('window', x.formless); if (x.perhaps) missing.set('perhaps', x.perhaps);
      const outer = x.panes.length + x.skin.length > 0; const { indoor, outdoor } = x; const airy = x.airflow === null || x.airflow > 0;
      if ((outer || airy) && indoor === null) lack('indoor'); if ((outer || (airy && x.supply === null)) && !outdoor) lack('outdoor');
      const warmer = (h) => (indoor === null || !outdoor ? null : outdoor[h] - indoor); const fresh = (h) => (indoor === null ? null : x.supply !== null ? x.supply - indoor : warmer(h));
      const sun = storage.spread(HOURS.map((h) => x.panes.reduce((a, p) => a + (p.sun && p.g !== null && p.glass !== null ? p.sun[h] * p.area * p.glass * p.g * (x.blind === null ? 1 : x.blind) : 0), 0)), x.shares || null);
      const slow = HOURS.map(() => 0); if (indoor !== null && outdoor) for (const s of x.skin) if (s.late && s.u !== null) { const { u } = s; storage.spread(outdoor, s.late).forEach((v, h) => { slow[h] += u * s.area * (v - indoor); }); }
      for (const s of x.skin) if (s.heat && s.u !== null) { const { u } = s; storage.spread(s.heat, s.late || null).forEach((v, h) => { slow[h] += u * s.area * v; }); }
      const hours = HOURS.map((h) => {
        const o = { people: (x.people || 0) * x.on[h], light: (x.light || 0) * x.on[h], equip: (x.equip || 0) * x.on[h], sun: sun[h], trans: ua * (warmer(h) || 0) + slow[h], air: AIR * (x.airflow || 0) * (fresh(h) || 0) };
        return Object.assign(o, { sum: LOADS.reduce((a, k) => a + o[k], 0) });
      });
      let hour = 0; for (const h of HOURS) if (hours[h].sum > hours[hour].sum + 1e-9) hour = h;
      // What is missing adds to the need, but heat through the outside and with the air takes from it when it is colder there at the hour of the peak.
      const adds = (d) => d !== null && d >= 0; const could = { indoor: false, outdoor: false, u: adds(warmer(hour)), skin: adds(warmer(hour)), external: adds(warmer(hour)), air: adds(fresh(hour)) };
      const list = Array.from(missing.entries()).map(([key, n]) => ({ key, n }));
      return { hours, hour, need: Math.max(0, hours[hour].sum), verdict: !list.length ? 'whole' : list.every((m) => could[m.key] !== false) ? 'least' : 'open', missing: list };
    }

    // ---- the model ----
    const OCCUPANCY = 'Pset_SpaceOccupancyRequirements'; const LOAD = 'Pset_SpaceThermalLoad'; const DESIGN = 'Pset_SpaceThermalDesign'; const HANDLING = 'Pset_SpaceAirHandlingDimensioning'; const REQUIRED = 'Pset_SpaceThermalRequirements'; const HVAC = 'Pset_SpaceHVACDesign'; const OUTSIDE = 'Pset_OutsideDesignCriteria';
    const CRITERIA = ['Pset_ThermalLoadDesignCriteria', 'Pset_ThermalLoad']; const SETS = [OCCUPANCY, LOAD, DESIGN, HANDLING, REQUIRED, HVAC, OUTSIDE, ...CRITERIA];
    const FLOWS = [[HANDLING, 'VentilationDesignAirFlow'], [DESIGN, 'VentilationAirFlowrate']];
    /** The properties above whose unit counts, IFC2X3's sources of heat by the later schemas' names, and whose word goes first among them. */
    const MEASURED = ['People', 'Lighting', 'EquipmentSensible', 'LightingLoadIntensity', 'ReceptacleLoadIntensity', ...FLOWS.map((x) => x[1])]; const HEATS = { PEOPLE: 'People', LIGHTING: 'Lighting', EQUIPMENT: 'EquipmentSensible' }; const ORDER = ['DESIGNMAXIMUM', 'DESIGN', 'MEASURED', 'COMMISSIONING', 'ASBUILT', 'SIMULATED'];
    const refsOf = (x) => [x].flat().map((r) => (r && r.r !== undefined ? Number(r.r) : 0)).filter(Boolean);
    /**
     * What the model says of its rooms, zones, storeys and building in the sets above. A power is in watts, a flow in l/s and a load per m² in W/m²; a temperature above
     * 150 is in kelvin, whatever the file calls its unit, since no room is at either otherwise. A value with a unit of its own is
     * counted by that, and left out when the unit cannot be converted (`odd`); `unread` are the loads of IFC2X3 that could not be used.
     * @param {string} id @param {Array<{id: number, storey: string, zones: Array<{id: number}>}>} rooms @param {Uint8Array} bytes
     */
    async function told(id, rooms, bytes) {
      const said = new Map(); const put = (eid, set, name, value, more) => { const v = num(value); said.set(eid + '|' + set + '|' + name, Object.assign({ v, text: value === null ? '' : String(value), name }, more)); };
      const quoted = (list) => list.map((x) => `'${x}'`).join(',');
      for (const [eid, set, name, value, n, from] of await rowsOf(id, `select id, uppsattning, namn, varde, tal, kalla from _properties where uppsattning in (${quoted(SETS)}) order by coalesce(kalla, '') = 'typ' desc`)) put(Number(eid), set, name, n === null ? value : n, { typed: from === 'typ' });
      /** The value of a property as the statements write it. @param {any[]} a */
      const valueOf = (a) => { const v = a && a[2] && typeof a[2] === 'object' && a[2].t !== undefined ? a[2].v : a && a[2]; return typeof v === 'number' || typeof v === 'string' ? v : null; };
      // A zone is no element of the tables, and a value's own unit is not in them: both are read from the statements.
      const zones = new Set(rooms.flatMap((r) => r.zones.map((z) => z.id)));
      const owned = new Map((await rowsOf(id, `select id, attribut from _entities where upper(typ) = 'IFCPROPERTYSINGLEVALUE' and attribut like '%#%' and (${MEASURED.map((name) => `attribut like '''${name}''%'`).join(' or ')})`)).map((r) => [Number(r[0]), schedule.argsOf(String(r[1]))])); let odd = 0;
      if (zones.size || owned.size) {
        const sets = new Map((await rowsOf(id, `select id, attribut from _entities where upper(typ) = 'IFCPROPERTYSET' and (${SETS.map((s) => `attribut like '%''${s}''%'`).join(' or ')})`)).map((r) => { const a = schedule.argsOf(String(r[1])); return [Number(r[0]), { name: a[2], props: refsOf(a[4]) }]; }));
        const on = new Map(); if (sets.size) for (const [text] of await rowsOf(id, "select attribut from _entities where upper(typ) = 'IFCRELDEFINESBYPROPERTIES'")) { const a = schedule.argsOf(String(text)); const set = refsOf(a[5]).find((x) => sets.has(x)); if (set) for (const z of refsOf(a[4])) if (zones.has(z) || sets.get(set).props.some((p) => owned.has(p))) on.set(z, (on.get(z) || []).concat(set)); }
        const wanted = [...new Set([...on.values()].flat().flatMap((s) => sets.get(s).props))]; const props = new Map(wanted.length ? (await rowsOf(id, `select id, attribut from _entities where id in (${wanted.join(',')}) and upper(typ) = 'IFCPROPERTYSINGLEVALUE'`)).map((r) => [Number(r[0]), schedule.argsOf(String(r[1]))]) : []);
        for (const [z, list] of on) for (const s of list) for (const p of sets.get(s).props) { const a = props.get(p); const v = valueOf(a); if (v !== null && zones.has(z)) put(z, sets.get(s).name, a[0], v, {}); }
        if (owned.size) {
          const unitOf = basis.unitsOf((await stepPick.pick(bytes, { classes: basis.UNITS })).records); const reached = new Set();
          for (const [e, list] of on) for (const s of list) for (const p of sets.get(s).props) if (owned.has(p)) {
            const a = owned.get(p); const unit = unitOf(refsOf(a[3])[0]); const v = valueOf(a); reached.add(p); if (v === null) continue;
            if (unit && unit.factor) put(e, sets.get(s).name, a[0], v, { factor: unit.factor }); else { said.delete(e + '|' + sets.get(s).name + '|' + a[0]); odd++; }
          }
          // One that a type holds is not followed to its rooms.
          for (const [p, a] of owned) if (!reached.has(p)) { odd++; for (const [key, x] of said) if (x.typed && x.name === a[0]) said.delete(key); }
        }
      }
      const spatial = await rowsOf(id, "select id, typ, namn from data where upper(typ) in ('IFCBUILDING', 'IFCBUILDINGSTOREY')"); const buildings = spatial.filter((r) => /BUILDING$/i.test(r[1])).map((r) => Number(r[0])); const storeys = new Map(spatial.filter((r) => /STOREY$/i.test(r[1])).map((r) => [String(r[2] || ''), Number(r[0])]));
      const one = buildings.length === 1 ? buildings : []; const units = await basis.load(bytes).then((b) => new Map(b.units.map((u) => [u.kind, u])), () => new Map()); const factor = (kind) => { const u = units.get(kind); return u && u.factor ? u.factor : 1; };
      const inSi = (x, kind) => (x ? x.v * (x.factor === undefined ? factor(kind) : x.factor) : null);
      const loads = await loadsOf((await rowsOf(id, "select id, attribut from _entities where upper(typ) = 'IFCSPACETHERMALLOADPROPERTIES'")).map((r) => [Number(r[0]), schedule.argsOf(String(r[1]))]),
        async () => (await rowsOf(id, "select attribut from _entities where upper(typ) = 'IFCRELDEFINESBYPROPERTIES'")).map((r) => schedule.argsOf(String(r[0])))); for (const [key, v] of loads.watts) if (!said.has(key)) said.set(key, { v, text: '' });
      /** The first of some properties an element or one of those it lies in says. */
      const first = (ids, list) => { for (const e of ids) for (const [set, name] of list) { const x = said.get(e + '|' + set + '|' + name); if (x && x.v !== null) return x; } return null; };
      const celsius = (x) => (x ? (x.v > 150 ? x.v - 273.15 : x.v) : null); const power = (x) => inSi(x, 'POWERUNIT'); const per = (x) => inSi(x, 'HEATFLUXDENSITYUNIT');
      const about = (/** @type {any} */ r) => {
        const own = [r.id]; const wide = own.concat(r.zones.map((z) => z.id)); const all = wide.concat(storeys.get(r.storey) || [], one); const criteria = (name) => CRITERIA.map((s) => [s, name]);
        const flow = first(own, FLOWS); const rates = ['NaturalVentilationRate', 'MechanicalVentilationRate'].map((name) => first(wide, [[REQUIRED, name], [HVAC, name]])).filter(Boolean);
        const count = first(own, [[OCCUPANCY, 'OccupancyNumberPeak'], [OCCUPANCY, 'OccupancyNumber']]); const space = first(wide, [[OCCUPANCY, 'AreaPerOccupant']]);
        return { people: power(first(own, [[LOAD, 'People']])), light: power(first(own, [[LOAD, 'Lighting']])), equip: power(first(own, [[LOAD, 'EquipmentSensible']])), lightPer: per(first(all, criteria('LightingLoadIntensity'))), equipPer: per(first(all, criteria('ReceptacleLoadIntensity'))),
          count: count ? count.v : null, space: space ? space.v : null, indoor: celsius(first(wide, [[REQUIRED, 'SpaceTemperatureSummerMax'], [HVAC, 'TemperatureSummerMax'], [REQUIRED, 'SpaceTemperatureMax'], [HVAC, 'TemperatureMax']])),
          flow: flow ? /** @type {number} */ (inSi(flow, 'VOLUMETRICFLOWRATEUNIT')) * 1000 : null, rate: rates.length ? rates.reduce((a, x) => a + x.v, 0) : null };
      };
      const day = one.length ? said.get(one[0] + '|' + OUTSIDE + '|CoolingDesignDay') : null; const station = one.length ? said.get(one[0] + '|' + OUTSIDE + '|WeatherDataStation') : null; const date = day ? /^\d{4}-\d\d-\d\d/.exec(day.text) : null; const heat = units.get('THERMODYNAMICTEMPERATUREUNIT');
      return { about, odd, unread: loads.unread, out: celsius(first(one, [[OUTSIDE, 'CoolingDryBulb']])), day: date ? date[0] : '', station: station ? station.text : '', watt: factor('POWERUNIT'), kelvin: !heat || heat.symbol !== '°C' };
    }

    /**
     * The dry heat of IFC2X3's IfcSpaceThermalLoadProperties per room, as Pset_SpaceThermalLoad has it in the later schemas. Of the property sources the design's own go first, and a design
     * minimum is not used; several of one source are loads of their own and are added up. When one of them cannot be used, neither can the sum.
     * @param {Array<[number, any[]]>} sets @param {() => Promise<any[][]>} relations @returns {Promise<{watts: Map<string, number>, unread: number}>}
     */
    async function loadsOf(sets, relations) {
      const e = (x) => (x && x.e) || ''; const plain = (x) => (x && typeof x === 'object' && x.t !== undefined ? x.v : x); const watts = new Map();
      const used = new Map(sets.filter(([, a]) => HEATS[e(a[5])] && e(a[13]) !== 'LATENT' && e(a[6]) !== 'DESIGNMINIMUM')); if (!used.size) return { watts, unread: 0 };
      const good = (a) => !refsOf(a[10]).length && (typeof plain(a[4]) !== 'number' || plain(a[4]) === 1) && ['SENSIBLE', 'RADIANT'].includes(e(a[13])) && plain(a[8]) >= 0;
      const rank = (a) => { const i = ORDER.indexOf(e(a[6])); return i < 0 ? ORDER.length : i; }; const groups = new Map(); let unread = 0;
      for (const a of await relations()) for (const s of refsOf(a[5])) { const x = used.get(s); if (x) for (const room of refsOf(a[4])) { const key = `${room}|${LOAD}|${HEATS[e(x[5])]}`; groups.set(key, (groups.get(key) || []).concat([x])); } }
      for (const [key, own] of groups) { const best = Math.min(...own.map(rank)); const chosen = own.filter((x) => rank(x) === best); if (chosen.every(good) && chosen.some((x) => e(x[13]) === 'SENSIBLE')) watts.set(key, chosen.reduce((sum, x) => sum + plain(x[8]), 0)); else unread++; }
      return { watts, unread };
    }
    /**
     * How many of some windows without a shape each room could hold: a room on the window's storey, or one from another that reaches a good bit into that storey's
     * height; every room when nothing says where the window is. @param {string[]} windows their storeys @param {Array<{id: number, storey: string, low: number, high: number}>} rooms @returns {Map<number, number>}
     */
    function holders(windows, rooms) {
      const out = new Map();
      for (const storey of windows) {
        const on = storey ? rooms.filter((r) => r.storey === storey) : []; const low = Math.min(...on.map((r) => r.low)); const high = Math.max(...on.map((r) => r.high));
        for (const r of rooms) if (!on.length || r.storey === storey || !r.storey || Math.min(r.high, high) - Math.max(r.low, low) > 0.5) out.set(r.id, (out.get(r.id) || 0) + 1);
      }
      return out;
    }

    /** @param {string} id @param {Record<string, any>} v building-analysis's inputs with DEFAULTS @returns {Promise<any>} */
    async function run(id, v) {
      const file = await model.original(id); if (!file) throw new Error(D.t('model.structure.nofile')); const bytes = file.bytes instanceof Uint8Array ? file.bytes : new Uint8Array(file.bytes);
      const listed = (await areas.areasOf(id)).rooms.filter((r) => r.kind !== 'GFA' && !r.external); if (!listed.length) return { kind: 'cooling', v, rooms: [] };
      const bodies = await D.require('data/wall-parts').bodies(ifc, bytes, ['IFCSPACE', ...WINDOWS, ...SOLIDS, 'IFCPLATESTANDARDCASE', 'IFCMEMBER', 'IFCMEMBERSTANDARDCASE']); const shaped = new Map(bodies.filter((b) => b.ix.length > 2).map((b) => [b.id, b]));
      const rooms = listed.filter((r) => shaped.has(r.id)); const said = await told(id, listed, bytes); const place = await sunAt.placeOf(id);
      const weather = { day: said.day || String(v.coolDay || ''), out: said.out === null ? num(v.coolOut) : said.out, swing: num(v.coolSwing), turbidity: num(v.coolTurbid), source: [...new Set([said.out !== null || said.day ? said.station : '', String(v.coolWeather || '').trim()])].filter(Boolean).join(', ') };
      const dated = /^(\d{4})-(\d\d)-(\d\d)$/.exec(weather.day); const sunny = !!place && !!dated && weather.turbidity !== null && weather.turbidity > 0; const suns = sunny ? shared.sunsOf(place, { sunDay: weather.day, sunFrom: '', sunTo: '' }) : [];
      const nth = dated ? Math.round((Date.UTC(Number(dated[1]), Number(dated[2]) - 1, Number(dated[3])) - Date.UTC(Number(dated[1]), 0, 0)) / 86400000) : 0;
      const { windows, solids, partOf, shades } = await shared.glassOf(id, bodies, {}); const env = await energy.envelopeOf(id); const unsaid = new Set(env.unsaid); const outer = new Map(env.elements.map((e) => [e.id, e.part])); const panes = new Map(windows.map((w) => [w.id, w]));
      // The outside's opaque parts: walls, roofs and doors the model calls outer, those that do not say, and a curtain wall's own closed panels.
      const skin = solids.map((b) => { const panel = (/^IFCPLATE/.test(b.type) && partOf.has(b.id)) || b.type === 'IFCCURTAINWALL'; const known = outer.has(b.id) || unsaid.has(b.id); return known || panel ? { id: b.id, pos: b.pos, ix: b.ix, probe: unsaid.has(b.id) || panel, top: /^IFCSLAB/.test(b.type) && outer.get(b.id) !== 'roof' } : null; }).filter(Boolean);
      const layers = await storage.read(id, bytes, bodies); const laid = await storage.waysOf(bytes, layers); const holds = solids.map((b) => b.id).filter((e) => layers.has(e));
      const part = (x) => (x > 1 ? x / 100 : x); const share = (key) => { const x = num(v[key]); return x === null ? null : part(x); }; const absorbed = await sunSkin.read(id, bytes); const film = num(v.coolFilm) > 0 ? num(v.coolFilm) : null;
      const got = new Map(rooms.length ? (await shared.compute({ task: 'sun', holds, rooms: rooms.map((r) => shaped.get(r.id)), open: rooms.map(() => false), windows, solids, suns, skin, warm: sunny && share('coolAbsorb') !== 0 })).rooms.map((x) => [x.id, x]) : []);
      const stated = await shared.stated(id, ['SolarHeatGainTransmittance', 'ThermalTransmittance']); const say = (e, name) => { const x = stated.get(e); return x && x[name] > 0 ? x[name] : null; }; const or = (a, b) => (a === null || a === undefined ? b : a);
      const uOf = (e) => or(say(e, 'ThermalTransmittance'), partOf.has(e) ? say(partOf.get(e), 'ThermalTransmittance') : null); const on = within(v.coolFrom, v.coolTo); const outdoor = weather.out === null ? null : outdoors(weather.out, weather.swing || 0); const seen = new Set();
      // A window without a shape belongs to the room whose boundary it is; the sum of that room can then only be the least.
      const blank = new Set((await rowsOf(id, "select id from data where upper(typ) in ('IFCWINDOW', 'IFCWINDOWSTANDARDCASE')")).map((r) => Number(r[0])).filter((e) => !shaped.has(e))); const lost = new Map();
      const placed = new Set(); const known = new Set(listed.map((r) => r.id));
      if (blank.size) for (const [text] of await rowsOf(id, "select attribut from _entities where upper(typ) like 'IFCRELSPACEBOUNDARY%'")) { const a = schedule.argsOf(String(text)); const [space] = refsOf(a[4]); const [e] = refsOf(a[5]); if (!known.has(space) || !blank.has(e)) continue; placed.add(e); if (!(a[8] && a[8].e === 'INTERNAL')) lost.set(space, (lost.get(space) || new Set()).add(e)); }
      // One that says it is not in the outside lets no sun in; the rest could be any room's near it.
      const among = `(${[...blank].join(',')})`; const inner = new Set(blank.size ? (await rowsOf(id, `select id from _properties where namn = 'IsExternal' and lower(varde) = 'false' and id in ${among}`)).map((r) => Number(r[0])) : []);
      const astray = blank.size ? (await rowsOf(id, `select id, vaning from data where id in ${among}`)).filter((r) => !placed.has(Number(r[0])) && !inner.has(Number(r[0]))).map((r) => String(r[1] || '')) : [];
      const perhaps = holders(astray, rooms.map((r) => { const { pos } = shaped.get(r.id); let low = Infinity; let high = -Infinity; for (let i = 2; i < pos.length; i += 3) { low = Math.min(low, pos[i]); high = Math.max(high, pos[i]); } return { id: r.id, storey: r.storey, low, high }; }));
      /** What the sun does to the outside of a part of the skin; with 0 in the field it is left out, whatever the model says. */
      const warmth = (s) => {
        if (share('coolAbsorb') === 0) return { from: [] }; if (!sunny || !s.sun) return { from: [], lack: 'weather' }; let lack = ''; const from = []; const heat = HOURS.map(() => 0);
        for (const f of s.sun) {
          const own = absorbed(f.id, f.way); const a = or(own, share('coolAbsorb')); if (a === null) { lack = 'absorb'; continue; } if (!a) continue; if (film === null) { lack = lack || 'film'; continue; }
          from.push(own === null ? 'typed' : 'model'); onPane(f, suns, nth, /** @type {number} */ (weather.turbidity)).forEach((w, h) => { heat[h] += f.share * a * w / film; });
        }
        return { from, heat: from.length ? heat : null, lack };
      };
      const counted = rooms.map((r) => {
        const x = got.get(r.id); const m = said.about(r); const people = or(m.count, m.space > 0 ? x.floor / m.space : num(v.coolSpace) > 0 ? x.floor / num(v.coolSpace) : null); const watts = num(v.coolPerson); const typed = (key) => (num(v[key]) === null ? null : num(v[key]) * x.floor);
        x.panes.forEach((p) => seen.add(p.id)); const mass = typed('coolMass'); const held = storage.ofRoom({ surfaces: x.holds, closed: x.closed }, layers, mass === null ? null : mass * 3600, laid);
        const input = { people: or(m.people, people === 0 ? 0 : people === null || watts === null ? null : people * watts), unmet: people === null ? 'people' : 'person', light: or(m.light, m.lightPer === null ? typed('coolLight') : m.lightPer * x.floor), equip: or(m.equip, m.equipPer === null ? typed('coolEquip') : m.equipPer * x.floor),
          on, indoor: or(m.indoor, num(v.coolIn)), outdoor, airflow: or(m.flow, m.rate !== null ? m.rate * x.volume / 3.6 : typed('coolAir')), supply: num(v.coolSupply), blind: share('coolBlind'),
          panes: x.panes.map((p) => { const g = say(p.id, 'SolarHeatGainTransmittance'); return { area: p.area, glass: or(panes.get(p.id).own, share('coolGlass')), g: g === null ? share('coolG') : part(g), u: or(uOf(p.id), num(v.coolU)), sun: sunny ? onPane(p, suns, nth, /** @type {number} */ (weather.turbidity)) : null }; }),
          skin: x.skin.map((s) => { const u = uOf(s.id); return Object.assign({ area: s.area, u, unsaid: unsaid.has(s.id), late: storage.delayOf(layers.get(s.id), u) }, warmth(s)); }), shares: held && held.shares, formless: (lost.get(r.id) || new Set()).size, perhaps: perhaps.get(r.id) || 0 };
        return Object.assign({ id: r.id, storey: r.storey, name: r.name, longName: r.longName, floor: x.floor, indoor: input.indoor, late: input.skin.filter((s) => s.late).reduce((a, s) => a + s.area, 0), outside: input.skin.reduce((a, s) => a + s.area, 0), warmed: [...new Set(input.skin.flatMap((s) => s.from))], held: held && { from: held.from, known: held.known } }, balance(input));
      });
      const hours = HOURS.map((h) => Object.assign({ h, out: outdoor ? outdoor[h] : null, need: counted.reduce((a, r) => a + Math.max(0, r.hours[h].sum), 0) }, Object.fromEntries(LOADS.map((k) => [k, counted.reduce((a, r) => a + r.hours[h][k], 0)]))));
      const unseen = windows.filter((w) => !seen.has(w.id)).length;
      return { kind: 'cooling', v, rooms: counted, without: listed.filter((r) => !shaped.has(r.id)).map((r) => ({ id: r.id, storey: r.storey, name: r.name, longName: r.longName })), hours, top: hours.reduce((a, b) => (b.need > a.need + 1e-9 ? b : a)), weather, place, sunny, odd: said.odd, unread: said.unread, watt: said.watt, kelvin: said.kelvin,
        loose: unseen, formless: blank.size, shades };
    }

    // ---- what is shown ----
    const spell = (h) => `${String(h).padStart(2, '0')}–${String((h + 1) % 24).padStart(2, '0')}`;
    /** @param {any} got @param {(key: string, p?: any) => string} t @returns {{columns: any[], rows: any[][]}} */
    function tableOf(got, t) {
      const cols = (list) => list.map(([name, type]) => ({ name, type: type || 'number', label: t('banalys.col.' + name) })); const parts = [['personer_w'], ['belysning_w'], ['utrustning_w'], ['sol_w'], ['transmission_w'], ['luft_w']];
      if (got.v.coolBy === 'hours') return { columns: cols([['klockan', 'text'], ['ute_c'], ['kyla_w'], ...parts]), rows: got.hours.map((o) => [spell(o.h), round(o.out, 1), round(o.need), ...LOADS.map((k) => round(o[k]))]) };
      const lacks = (r) => r.missing.map((m) => t('banalys.cool.lack.' + m.key, { n: m.n })).join(', ');
      return { columns: cols([['vaning', 'text'], ['namn', 'text'], ['langt_namn', 'text'], ['kyla_w'], ['omfattning', 'text'], ['kyla_wm2'], ['klockan', 'text'], ['saknas', 'text'], ['golv_m2'], ...parts]),
        rows: got.rooms.map((r) => { const o = r.hours[r.hour]; return [r.storey, r.name, r.longName, round(r.need), t('banalys.cool.' + r.verdict), r.floor > 0 ? round(r.need / r.floor, 1) : null, r.need > 0 ? spell(r.hour) : '', lacks(r), round(r.floor, 1), ...LOADS.map((k) => round(o[k]))]; })
          .concat(got.without.map((r) => [r.storey, r.name, r.longName, null, t('banalys.cool.not'), null, '', t('banalys.cool.lack.shape'), null, ...LOADS.map(() => null)])) };
    }
    /** What is said of the heat the building holds back. @param {any} got @param {(key: string, p?: any) => string} t @param {(n: any, d?: number) => string} n @returns {string[]} */
    function storeOf(got, t, n) {
      const by = (/** @type {string} */ from) => got.rooms.filter((r) => r.held && r.held.from === from); const model = by('model'); const typed = by('typed'); 
      const out = got.rooms.filter((r) => r.outside > 0); const late = out.filter((r) => r.late > 0); const slow = !out.length ? '' : late.length ? t('banalys.cool.late', { n: n(late.length), all: n(out.length), share: n(100 * late.reduce((a, r) => a + r.late / r.outside, 0) / late.length) }) : t('banalys.cool.late.none');
      if (!model.length && !typed.length) return [t('banalys.cool.store'), slow].filter(Boolean);
      const from = String(got.v.coolMassFrom || '').trim(); const left = got.rooms.length - model.length - typed.length;
      return [t('banalys.cool.store.how'), model.length ? t('banalys.cool.store.model', { n: n(model.length), all: n(got.rooms.length), share: n(100 * model.reduce((a, r) => a + r.held.known, 0) / model.length) }) : '',
        typed.length ? t('banalys.cool.store.typed', { n: n(typed.length), mass: n(num(got.v.coolMass), 1) }) + ' ' + (from ? t('banalys.cool.store.source', { source: from }) : t('banalys.cool.store.nosource')) : '', left ? t('banalys.cool.store.none', { n: n(left) }) : '', slow].filter(Boolean);
    }
    /** What is said of the sun on the outside. @param {any} got @param {(key: string, p?: any) => string} t @param {(n: any, d?: number) => string} n @returns {string[]} */
    function skinOf(got, t, n) {
      const out = got.rooms.filter((r) => r.outside > 0); if (!out.length) return []; const some = out.filter((r) => r.warmed.length); const by = (/** @type {string} */ from) => some.filter((r) => r.warmed.includes(from)).length;
      const lacks = ['absorb', 'film', 'weather'].filter((k) => out.some((r) => r.missing.some((m) => m.key === k))); const from = String(got.v.coolSkinFrom || '').trim(); const typed = by('typed');
      const left = lacks.length ? t(some.length ? 'banalys.cool.skin.some' : 'banalys.cool.skin.none', { list: lacks.map((k) => t('banalys.cool.skin.lack.' + k)).join(', ') }) : some.length ? '' : t('banalys.cool.skin.zero');
      return [some.length ? t('banalys.cool.skin', { n: n(some.length), all: n(out.length), film: n(num(got.v.coolFilm), 1) }) : '', by('model') ? t('banalys.cool.skin.model', { n: n(by('model')) }) : '', typed ? t('banalys.cool.skin.typed', { n: n(typed), share: n(num(got.v.coolAbsorb), 2) }) : '',
        some.length ? (from ? t('banalys.cool.store.source', { source: from }) : t('banalys.cool.store.nosource')) : '', left].filter(Boolean);
    }
    /** The result in a sentence, how it is counted and what it rests on. @param {any} got @param {(key: string, p?: any) => string} t @param {(n: any, d?: number) => string} n @returns {{lead: string, rest: string[], all: string}} */
    function partsOf(got, t, n) {
      const done = (lead, rest) => ({ lead, rest, all: [lead, ...rest].join(' ') }); const w = got.weather; if (!got.rooms.length && !(got.without || []).length) return done(t('banalys.norooms'), []);
      const some = got.rooms.filter((r) => r.verdict !== 'whole').length + got.without.length; const extent = got.rooms.some((r) => r.verdict === 'open') ? 'open' : some ? 'least' : 'whole';
      const lead = [got.top.need > 0 ? t('banalys.cool.lead.' + extent, { need: n(got.top.need / 1000, 2), hour: spell(got.top.h) }) : t('banalys.cool.lead.none' + (some ? '.some' : '')), some ? t('banalys.cool.some', { n: n(some), all: n(got.rooms.length + got.without.length) }) : '', t('banalys.cool.simple')].filter(Boolean).join(' ');
      return done(lead, [t('banalys.cool.how'), ...storeOf(got, t, n), ...skinOf(got, t, n), t('banalys.cool.leaves'),
        got.sunny ? t('banalys.cool.sun', { day: w.day, turbidity: n(w.turbidity, 1) }) : t('banalys.cool.nosun', { list: [got.place ? '' : t('banalys.cool.nosun.place'), w.day ? '' : t('banalys.cool.nosun.day'), w.turbidity > 0 ? '' : t('banalys.cool.nosun.turbidity')].filter(Boolean).join(', ') }),
        w.out === null ? '' : t(w.swing === null ? 'banalys.cool.out.level' : 'banalys.cool.out', { out: n(w.out, 1), swing: n(w.swing, 1) }), w.source ? t('banalys.cool.weather', { source: w.source }) : t('banalys.cool.weather.none'), String(got.v.coolGains || '').trim() ? t('banalys.cool.gains', { source: String(got.v.coolGains).trim() }) : t('banalys.cool.gains.none'), t('banalys.cool.first'),
        got.sunny ? t('model.sun.method.zone', { zone: Intl.DateTimeFormat().resolvedOptions().timeZone || '' }) : '', got.sunny ? t('banalys.north.' + (got.place.north === 'model' ? 'none' : got.place.north)) : '', got.sunny && got.place.preset ? t('banalys.sun.preset') : '',
        got.formless > 0 ? t('banalys.cool.formless', { n: got.formless }) : '', got.loose ? t('banalys.cool.loose', { n: got.loose }) : '', got.odd ? t('banalys.cool.odd', { n: got.odd }) : '', got.unread ? t('banalys.cool.unread', { n: got.unread }) : '', got.shades ? t('banalys.shades', { n: got.shades }) : ''].filter(Boolean));
    }

    /**
     * The result as steps in Ändringar, on the standard's place for each schema: the heat each room gets at its peak and the temperature it is held at. Only the rooms where
     * nothing is missing, since the property has no way to say "at least". Heat that the air takes away is no gain and is left out. @param {any} got @param {string} schema
     */
    function stepsOf(got, schema) {
      const new43 = /^IFC4X3/i.test(schema); const pset = new43 ? HANDLING : DESIGN;
      return got.rooms.filter((r) => r.verdict === 'whole' && r.need > 0).map((r) => { const o = r.hours[r.hour]; const gain = o.sum - Math.min(0, o.air); return { tool: 'set_properties', args: { ids: [r.id], pset, properties: [{ name: new43 ? 'SensibleHeatGain' : 'TotalSensibleHeatGain', value: round(gain / got.watt, got.watt > 1 ? 3 : 0) }].concat(r.indoor === null ? [] : [{ name: 'CoolingDryBulb', value: round(r.indoor + (got.kelvin ? 273.15 : 0), 2) }]) } }; });
    }
    /** @param {string} id @param {any} got */
    async function steps(id, got) { const ds = await datasets.get(id); return stepsOf(got, String((ds && ds.model && ds.model.schema) || '')); }
    return { DEFAULTS, LOADS, clearSky, onPane, outdoors, within, balance, loadsOf, holders, run, tableOf, partsOf, stepsOf, steps };
  });
})();
