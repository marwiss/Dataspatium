// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The pressure drop from the terminals to the fan or the pump, the worst way, what is left to throttle and proposed sizes, for air and
 * for water under pressure (P-1611). Counted from the model each time and written nowhere, since IFC has no place for a part's drop.
 *
 * What IFC4 and IFC 4.3 have for each value (IFC2X3 has none for the flow, so there nothing is counted):
 * - Flow: as analysis/air-flow for air; for water the set point of Pset_DistributionPortTypePipe.VolumetricFlowRate on the terminal's port. Not
 *   MassFlowRate, which needs a density, nor a sprinkler type's DischargeFlowRate, which is what the product gives.
 * - Temperature: the set points of the ports (Temperature, DryBulbTemperature) when they all say one. What the fluid is has no place of its own.
 * - Roughness: InteriorRoughnessCoefficient of Pset_DuctSegmentOccurrence and Pset_PipeSegmentOccurrence. A fitting's own is not used: its loss is its ζ.
 * - Loss of a fitting: Pset_PipeFittingTypeCommon.FittingLossFactor, read as ζ. A duct fitting has LossCoefficient only in Pset_DuctFittingPHistory,
 *   as a time series, which is a measurement and no design, as are PressureDrop of a terminal and of a damper; the person gives those.
 * - Valve: Pset_ValveTypeCommon.FlowCoefficient, which may be a Kv or a Cv and does not say which, so the person does.
 * - Damper: OpenPressureDrop at NominalAirFlowRate, and filter: PressureDropCurve, else NominalPressureDrop at NominalFlowrate, by the square of the
 *   flow; without the flow it is for, a drop is not used. A damper's LossCoefficentCurve needs the blade's angle. Coil: WaterPressureDropCurve.
 * - Fan: NominalTotalPressure is held against the worst way. The ports' Pressure is the pressure in a point, not a loss, and is not read;
 *   Pset_DistributionSystemTypeVentilation.FrictionLoss is a number whose unit the file does not show, so it is no limit here.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/pressure-drop', ['data/model', 'data/ifc-step', 'analysis/network-checks', 'analysis/flow-balance', 'analysis/pressure-core', 'analysis/run-measures', 'platform/storage/idb'], (model, ifcStep, network, balance, core, measures, idb) => {
    const MEDIA = { air: balance.AIR, water: balance.WATER };
    /** One Cv, in US gallons per minute at one psi, is this much of a Kv, in m³/h at one bar. */
    const CV = 0.8650;
    /** What is the same part to the person: its class, its kind, its type and, where the flow divides, the side. */
    const keyOf = (n, said, side) => [n.typ.toUpperCase(), said.kind || '', said.typeName || '', side].join('|');

    /**
     * @typedef {{temperature: number|null, density: number|null, viscosity: number|null, fluidSource: string, rough: number|null, roughSource: string, coefficient: string, losses: Record<string, {value: number, source: string}>,
     *   velocity: number|null, loss: number|null, sizeSource: string, sizes: string}} Choice what the person gives: °C, kg/m³ and mm²/s (both, instead of the temperature), mm, 'kv' or 'cv',
     *   ζ or Pa by keyOf, and for proposed sizes the highest m/s and Pa/m with a source and a list of sizes in mm
     */
    /** @returns {Choice} */
    const empty = () => ({ temperature: null, density: null, viscosity: null, fluidSource: '', rough: null, roughSource: '', coefficient: '', losses: {}, velocity: null, loss: null, sizeSource: '', sizes: '' });

    /**
     * @param {any} net @param {any} said data/ifc-step flowValues with maps @param {string} key 'air' or 'water' @param {Choice} c
     * @param {{runs?: Map<number, any>|null, sizes?: Map<number, any>|null, places?: Record<string, number[]>|null}} [more]
     */
    function count(net, said, key, c, more = {}) {
      const medium = MEDIA[key]; const got = balance.solve(net, said, medium); const runs = more.runs || new Map(); const sizes = more.sizes || new Map(); const places = more.places || {};
      const own = (n) => said.parts.get(n.id) || {}; const systemOf = (n) => Array.from(net.systems.values()).filter((s) => s.members.has(n)).map((s) => s.name).filter(Boolean).join(', ');
      const facts = (n) => ({ id: n.id, guid: n.guid, typ: n.typ, namn: n.namn, system: systemOf(n) });
      // The fluid: the person's own figures, else the formulas at the person's temperature or the one all ports say.
      const warm = Array.from(new Set(got.parts.flatMap((x) => x.ports.map((p) => (said.ports.get(p.id) || {}).temperature)).filter((v) => typeof v === 'number').map((v) => Math.round(v * 100) / 100)));
      const temperature = c.temperature !== null ? c.temperature : warm.length === 1 ? warm[0] : null;
      const fluid = c.density && c.viscosity ? { density: c.density, viscosity: c.viscosity * 1e-6 } : core.fluidOf(key, /** @type {number} */ (temperature));
      const section = (n) => core.sectionOf(runs.get(n.id), n.ports.map((p) => sizes.get(p.id)));
      /** The room at a port: its own size, or that of the duct or pipe it meets. */
      const sectionAt = (p) => core.sectionOf(null, [sizes.get(p.id)]) || p.to.map((o) => (o.owner && medium.segment.test(o.owner.typ) ? section(o.owner) : core.sectionOf(null, [sizes.get(o.id)]))).find(Boolean) || null;
      const lengths = measures.measure({ nodes: new Map(got.parts.filter((x) => medium.segment.test(x.n.typ)).map((x) => [x.n.id, x.n])) }, sizes, runs);
      const flowAt = (p) => Math.abs(got.flow.get(p)); const roughOf = (n) => (typeof own(n).rough === 'number' ? own(n).rough : c.rough === null ? null : c.rough / 1000);
      /** Straight on or to the side, by the ports' places about their middle; '' for a part of two ports or without places. */
      const sideOf = ({ n, near, far }) => {
        const all = got.at.get(n).ports; if (!far || all.length < 3) return ''; const at = all.map((p) => places[p.guid]); if (at.some((x) => !x)) return 'unsaid';
        const mid = [0, 1, 2].map((i) => at.reduce((s, x) => s + x[i], 0) / at.length); const [a, b] = [near, far].map((p) => places[p.guid].slice(0, 3).map((v, i) => v - mid[i]));
        const cos = a.reduce((s, v, i) => s + v * b[i], 0) / (Math.hypot(...a) * Math.hypot(...b) || 1); return cos < -0.7 ? 'straight' : 'branch';
      };
      const asked = new Map();
      /** A part's loss in Pa, or why it is not counted. */
      const lossOf = (part) => {
        const { n, near } = part; const x = own(n); const q = flowAt(near); const no = (why) => ({ loss: null, why }); if (!fluid) return no('fluid');
        if (medium.segment.test(n.typ)) {
          const s = section(n); const length = (lengths.get(n.id) || {}).length; const rough = roughOf(n);
          return got.at.get(n).ports.length > 2 ? no('taps') : !s ? no('nosize') : !length ? no('length') : rough === null ? no('rough') : { loss: core.perMetre(q, s, rough, fluid) * length, why: '' };
        }
        if (x.curve) { const loss = core.curveAt(x.curve, q); if (loss !== null) return { loss, why: '' }; }
        if (typeof x.drop === 'number' && x.nominal > 0) return { loss: x.drop * (q / x.nominal) ** 2, why: '' };
        // Kv is the flow in m³/h of water of 1000 kg/m³ at 1 bar.
        if (x.coefficient > 0 && c.coefficient) return { loss: 1e5 * (q * 3600 / (x.coefficient * (c.coefficient === 'cv' ? CV : 1))) ** 2 * fluid.density / 1000, why: '' };
        const at = keyOf(n, x, sideOf(part)); const given = c.losses[at]; const factor = n.through; const file = typeof x.factor === 'number';
        if (!file) { const a = asked.get(at) || { key: at, typ: n.typ, kind: x.kind || '', typeName: x.typeName || '', side: sideOf(part), factor, coefficient: x.coefficient > 0, ids: new Set() }; a.ids.add(n.id); asked.set(at, a); if (!given) return no(x.coefficient > 0 ? 'coefficient' : 'loss'); if (!factor) return { loss: given.value, why: '' }; }
        const s = sectionAt(near); return s ? { loss: (file ? x.factor : given.value) * fluid.density * (q / s.area) ** 2 / 2, why: '' } : no('nosize');
      };
      const { groups, apart } = core.waysOf(got, medium, lossOf, systemOf); const partFacts = (p) => Object.assign(facts(p.n), { loss: p.loss, why: p.why, flow: flowAt(p.near) });
      const roots = groups.map((g) => ({ root: facts(g.root), sure: g.sure, pressure: typeof own(g.root).pressure === 'number' ? own(g.root).pressure : null, total: g.worst.total, least: g.worst.missing.length > 0,
        paths: g.paths.map((p) => Object.assign(facts(p.n), { flow: p.flow, total: p.total, left: p.left, missing: p.missing.length, parts: p.parts.map(partFacts) })), branches: g.branches.map((b) => Object.assign(facts(b.n), { to: b.next ? facts(b.next) : null, ends: b.ends, throttle: b.throttle })) }));
      const runsOut = got.parts.filter((x) => medium.segment.test(x.n.typ)).map(({ n, ports }) => {
        const known = !got.why.has(n) && ports.every((p) => got.flow.has(p)); const flow = known ? Math.max(0, ...ports.map(flowAt)) : null; const s = section(n); const rough = roughOf(n);
        return Object.assign(facts(n), { flow, why: known ? [] : got.why.get(n) || ['open'], size: (lengths.get(n.id) || {}).size || null, velocity: flow !== null && s ? flow / s.area : null, perMetre: flow !== null && s && rough !== null && fluid ? core.perMetre(flow, s, rough, fluid) : null, rough });
      });
      const missing = new Map(); for (const g of groups) for (const p of g.paths) for (const x of p.missing) missing.set(x.n.id + x.why, partFacts(x));
      // Why there is no way at all, where no terminal can say it for itself (G504).
      const noway = groups.length || apart.length ? '' : got.terminals.length ? 'zero' : 'noterminal';
      return { key, noway, terminals: got.terminals.length, fluid, temperature, fromFile: c.temperature === null && warm.length === 1, roots, apart: apart.map((x) => Object.assign(facts(x.n), { why: x.why })), runs: runsOut, missing: Array.from(missing.values()), asked: Array.from(asked.values(), (a) => Object.assign(a, { ids: Array.from(a.ids) })), schema: said.schema,
        uneven: got.uneven.map((x) => facts(x.n)), about: { net, medium, sizes, bodies: runs, said, got } };
    }

    /** The sizes a person writes, in mm: 160; 200x100. A comma inside a number is a decimal. @param {string} text @returns {{list: Array<{w: number, h: number, round: boolean}>, unread: string[]}} metres, and what is no size */
    function sizesOf(text) {
      const list = []; const unread = [];
      for (const x of String(text || '').split(/[;\s]+|,\s+/).filter(Boolean)) {
        const m = /^(\d+(?:[.,]\d+)?)(?:[x×](\d+(?:[.,]\d+)?))?$/i.exec(x); const [w, d] = [1, 2].map((i) => (m && m[i] ? Number(m[i].replace(',', '.')) / 1000 : 0));
        if (w > 0 && (!m || !m[2] || d > 0)) list.push({ w, h: d || w, round: !d }); else unread.push(x);
      }
      return { list, unread };
    }

    /**
     * The least size that keeps the velocity and the loss per metre, for each duct or pipe that now has another: out of the model's types, or the
     * person's own list, taken as inner measures. @param {any} r count's @param {Choice} c
     * @returns {Array<{id: number, now: string|null, size: string|null, type: number|null, z: any, velocity: number|null, perMetre: number|null, why: string}>} size null, with 'none', when no size is enough;
     *   why: what keeps it from becoming a step by itself ('notype', 'shape', 'said'), else ''
     */
    function propose(r, c) {
      if (!(c.velocity > 0) && !(c.loss > 0)) return [];
      const { medium, bodies, said, got, net, sizes } = r.about; const listed = sizesOf(c.sizes).list; const cls = medium.key === 'air' ? 'IFCDUCTSEGMENTTYPE' : 'IFCPIPESEGMENTTYPE'; const out = [];
      const all = listed.length ? listed.map((size) => ({ id: null, size, wall: 0 })) : said.types.filter((x) => x.cls === cls);
      for (const x of r.runs) {
        if (!(x.flow > 0) || (c.loss > 0 && (x.rough === null || !r.fluid))) continue;
        const n = net.nodes.get(x.id); const body = bodies.get(x.id); const now = core.sectionOf(body, n.ports.map((p) => sizes.get(p.id))); const round = body && body.size ? body.size.round : null;
        const fit = all.filter((t) => round === null || t.size.round === round).map((t) => ({ t, s: core.sectionOf({ size: t.size, wall: t.wall }, []) })).filter((y) => y.s).map((y) => ({ t: y.t, s: y.s, velocity: x.flow / y.s.area, perMetre: x.rough !== null && r.fluid ? core.perMetre(x.flow, y.s, x.rough, r.fluid) : null }))
          .filter((y) => (!(c.velocity > 0) || y.velocity <= c.velocity * (1 + 1e-6)) && (!(c.loss > 0) || y.perMetre <= c.loss * (1 + 1e-6))).sort((a, b) => a.s.area - b.s.area || a.t.id - b.t.id)[0];
        if (!fit) { out.push({ id: x.id, now: x.size, size: null, type: null, z: null, velocity: null, perMetre: null, why: 'none' }); continue; }
        if (now && Math.abs(now.area - fit.s.area) <= 1e-3 * now.area) continue;
        const at = said.parts.get(x.id) || {}; const ports = got.at.get(n).ports.some((p) => { const z = sizes.get(p.id); return z && (z.nominal || z.outer || z.inner || z.width); });
        out.push({ id: x.id, now: x.size, size: measures.ofProfile(fit.t.size), type: fit.t.id, z: fit.t, velocity: fit.velocity, perMetre: fit.perMetre, why: fit.t.id === null ? 'notype' : !at.drawn ? 'shape' : ports ? 'said' : '' });
      }
      return out;
    }

    /** Whether a duct's or pipe's new size fits what a port is connected to: with that one's own new size, or with what it says now. @param {any} r @param {any} x a proposal @param {any} o the other's port @param {any} [other] the other's proposal */
    const fitsAt = ({ sizes, bodies, medium }, x, o, other) => { const near = o.owner; const run = near && medium.segment.test(near.typ) ? bodies.get(near.id) : null; return network.compared(network.measuresOf(null, x.z), other ? network.measuresOf(null, other.z) : network.measuresOf(sizes.get(o.id), run)); };
    /**
     * The proposals that cannot become steps whichever others are chosen with them, since something they are connected to fits neither now nor
     * with a new size of its own (G505). @param {any} r count's @param {any[]} proposals @returns {Map<number, {id: number, why: string, to: any}>}
     */
    function cannot(r, proposals) {
      const out = new Map(); const by = new Map(proposals.filter((x) => !x.why).map((x) => [x.id, x]));
      for (let again = true; again;) {
        again = false;
        for (const x of by.values()) {
          if (out.has(x.id)) continue;
          for (const p of r.about.net.nodes.get(x.id).ports) for (const o of p.to) {
            const near = o.owner; const other = near && !out.has(near.id) ? by.get(near.id) : null; const now = fitsAt(r.about, x, o); const then = other ? fitsAt(r.about, x, o, other) : null;
            if (!(now && now.same) && !(then && then.same) && !out.has(x.id)) { out.set(x.id, { id: x.id, why: now ? 'unfit' : 'untold', to: near ? { id: near.id, typ: near.typ, namn: near.namn } : null }); again = true; }
          }
        }
      }
      return out;
    }

    /**
     * The steps that give the chosen ducts and pipes their new type, and those held back because what they are connected to would no longer fit:
     * a neighbour among the chosen counts with its new size, another with what it says. Changing the fittings with them is another tool's (P-1600).
     * @param {any} r count's @param {any[]} proposals @param {Set<number>} chosen
     * @returns {{steps: Array<{tool: string, args: any}>, held: Array<{id: number, why: string, to: any}>}}
     */
    function stepsOf(r, proposals, chosen) {
      const { net } = r.about; const held = new Map(); const by = new Map(proposals.filter((x) => chosen.has(x.id)).map((x) => [x.id, x]));
      const facts = (n) => (n ? { id: n.id, typ: n.typ, namn: n.namn } : null);
      for (const x of by.values()) if (x.why) held.set(x.id, { id: x.id, why: x.why, to: null });
      // One held back is a neighbour that keeps its size, so it is gone through until nothing changes.
      for (let again = true; again;) {
        again = false;
        for (const x of by.values()) {
          if (held.has(x.id)) continue;
          for (const p of net.nodes.get(x.id).ports) for (const o of p.to) {
            const near = o.owner; const other = near && !held.has(near.id) ? by.get(near.id) : null; const fits = fitsAt(r.about, x, o, other);
            if ((!fits || !fits.same) && !held.has(x.id)) { held.set(x.id, { id: x.id, why: fits ? 'unfit' : 'untold', to: facts(near) }); again = true; }
          }
        }
      }
      const types = new Map(); for (const x of by.values()) if (!held.has(x.id)) types.set(x.type, (types.get(x.type) || []).concat(x.id));
      return { steps: Array.from(types, ([type, ids]) => ({ tool: 'change_type', args: { ids, type } })), held: Array.from(held.values()) };
    }

    /** What the person has given for a model. @param {string} id @param {string} key @returns {Promise<Choice>} */
    async function choice(id, key) { return Object.assign(empty(), await idb.getSetting(`pressure.${key}.${id}`, null) || {}); }
    /** @param {string} id @param {string} key @param {Choice} c */
    const keep = (id, key, c) => idb.setSetting(`pressure.${key}.${id}`, c);

    /** What a model holds, read once for both fluids. @param {string} id @returns {Promise<any>} null without installations with ports, or without its file */
    async function load(id) {
      const { ds, net, runs, sizes, places } = await network.read(id, false); if (!net.ports.size) return null;
      const file = await model.original(id); if (!file) return null;
      const got = await ifcStep.flowValues(id + ':' + ((ds && ds.updatedAt) || '') + D.require('data/datasets').waits(id), async () => file.bytes, { ports: Array.from(net.ports.keys()), parts: Array.from(net.nodes.keys()), systems: Array.from(net.systems.keys()) });
      const said = { ports: new Map(got.ports), parts: new Map(got.parts), systems: new Map(got.systems), types: got.types, unit: got.unit, schema: got.schema };
      return { net, said, more: { runs, sizes, places }, other: !!(ds && ds.source && ds.source.owner === 'other') };
    }
    return { empty, count, sizesOf, propose, cannot, stepsOf, choice, keep, load };
  });
})();
