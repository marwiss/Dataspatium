// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The ports of what installations begin, end or are changed in (P-1597): which ports a washbasin, an outlet, a pump or a valve has, by
 * IFC4's own port names, FlowDirection and SystemType for its class and PredefinedType, where on its body they sit, and the
 * create_port steps that make them. A run of pipe or duct then starts at them (ui/bearbeta/pipe-tool).
 *
 * The standard gives a bath, a sink and a shower a drain only: the water is the tap's (IfcValve FAUCET). Ports that are seldom used are
 * left out, so that they are no false open ends: a refrigerator's water, a tumble dryer's gas, and the jacks and sockets of outlets
 * and luminaires. Pure; metres in the element's own coordinates, its back towards -y unless told otherwise.
 *
 *   usesOf(cls, predefined) → [{name, flow, system, face}]
 *   stepsOf(uses, box) → the args of create_port without `element`
 *   waiting(ops, types) → the open ports of a change set's elements in their storey's plane, with the way out of the element
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/port-uses', ['ai/many-steps'], (many) => {
    const RAD = Math.PI / 180;
    /** The farthest from an element's origin that the core places a port, metres. */
    const FAR = 200;
    const tidy = (/** @type {number} */ v) => Math.round(v * 1e6) / 1e6 + 0;
    /** What each port is: the way of the flow and IfcDistributionSystemEnum. @type {Record<string, string[]>} */
    const [IN, OUT] = ['SINK', 'SOURCE'];
    const cold = ['ColdWater', IN, 'DOMESTICCOLDWATER', 'back']; const hot = ['HotWater', IN, 'DOMESTICHOTWATER', 'back']; const power = ['Power', IN, 'ELECTRICAL', 'back'];
    const drain = ['Drainage', OUT, 'DRAINAGE', 'under']; const wall = ['Drainage', OUT, 'DRAINAGE', 'back'];
    const through = (/** @type {string} */ system) => [['Inlet', IN, system, 'left'], ['Outlet', OUT, system, 'right']];
    const trap = (/** @type {string} */ system) => [['Inlet', IN, system, 'top'], ['Outlet', OUT, system, 'under']];
    const some = (/** @type {string[]} */ kinds, /** @type {string[][]} */ list) => Object.fromEntries(kinds.map((k) => [k, list]));
    /** By class and PredefinedType; '*' for a class whose kinds all have the same. @type {Record<string, Record<string, string[][]>>} */
    const USES = {
      IfcSanitaryTerminal: { ...some(['BATH', 'SHOWER', 'SINK'], [drain]), ...some(['BIDET', 'CISTERN', 'SANITARYFOUNTAIN', 'WASHHANDBASIN'], [cold, hot, drain]), ...some(['TOILETPAN', 'URINAL'], [cold, drain]) },
      IfcElectricAppliance: { DISHWASHER: [power, hot, wall], WASHINGMACHINE: [power, cold, hot, wall], TUMBLEDRYER: [power, ['Exhaust', IN, 'EXHAUST', 'back']], ...some(['ELECTRICCOOKER', 'FREEZER', 'FRIDGE_FREEZER', 'HANDDRYER', 'MICROWAVE', 'REFRIGERATOR'], [power]) },
      IfcAirTerminal: { ...some(['DIFFUSER', 'REGISTER'], [['Air', IN, 'AIRCONDITIONING', 'top']]), GRILLE: [['Air', OUT, 'VENTILATION', 'top']] },
      IfcDamper: { '*': [['AirIn', IN, 'AIRCONDITIONING', 'left'], ['AirOut', OUT, 'AIRCONDITIONING', 'right']] },
      IfcFan: { '*': [['AirIn', IN, 'AIRCONDITIONING', 'left'], ['AirOut', OUT, 'AIRCONDITIONING', 'right']] },
      IfcPump: { '*': [power, ...through('')] },
      IfcValve: { '*': through(''), ...some(['DRAWOFFCOCK', 'FAUCET', 'GASCOCK', 'GASTAP', 'STOPCOCK'], [['Inlet', IN, '', 'back']]), MIXING: [['Inlet#1', IN, '', 'left'], ['Inlet#2', IN, '', 'left'], ['Outlet', OUT, '', 'right']] },
      IfcFlowMeter: { ENERGYMETER: through('ELECTRICAL'), GASMETER: through('GAS'), OILMETER: through('OIL'), WATERMETER: through('DOMESTICCOLDWATER') },
      IfcFireSuppressionTerminal: { FIREHYDRANT: [['Line', IN, 'FIREPROTECTION', 'under']], SPRINKLER: [['Line', IN, 'FIREPROTECTION', 'top']] },
      IfcSpaceHeater: { RADIATOR: through('HEATING'), CONVECTOR: [power] },
      IfcBoiler: { WATER: [['Gas', IN, 'GAS', 'back'], ['ColdWater', IN, 'DOMESTICCOLDWATER', 'back'], ['HotWater', OUT, 'DOMESTICHOTWATER', 'back'], ['Exhaust', OUT, 'EXHAUST', 'top']], STEAM: [['Gas', IN, 'GAS', 'back'], ['Condenser', OUT, 'CONDENSERWATER', 'back'], ['Heating', OUT, 'HEATING', 'back'], ['Exhaust', OUT, 'EXHAUST', 'top']] },
      IfcUnitaryEquipment: { AIRHANDLER: [['OutsideAirIn', IN, 'VENTILATION', 'left'], ['ExhaustAirOut', OUT, 'EXHAUST', 'left'], ['ReturnAirIn', IN, 'AIRCONDITIONING', 'right'], ['SupplyAirOut', OUT, 'AIRCONDITIONING', 'right'],
        ['HeatingIn', IN, 'HEATING', 'back'], ['HeatingOut', OUT, 'HEATING', 'back'], ['ChilledWaterIn', IN, 'CHILLEDWATER', 'back'], ['ChilledWaterOut', OUT, 'CHILLEDWATER', 'back'], power, ['Control', IN, 'CONTROL', 'back']] },
      IfcWasteTerminal: { FLOORTRAP: trap('DRAINAGE'), ...some(['FLOORWASTE', 'GULLYSUMP', 'GULLYTRAP', 'WASTEDISPOSALUNIT', 'WASTETRAP'], trap('WASTEWATER')), ROOFDRAIN: [['Outlet', OUT, 'RAINWATER', 'under']] },
      IfcOutlet: { POWEROUTLET: [['Line', IN, 'ELECTRICAL', 'back']], DATAOUTLET: [['Line', IN, 'DATA', 'back']], TELEPHONEOUTLET: [['Line', IN, 'TELEPHONE', 'back']] },
      IfcSwitchingDevice: { '*': [['Line', IN, 'ELECTRICAL', 'back'], ['Load', OUT, 'ELECTRICAL', 'back']] },
      IfcElectricDistributionBoard: { '*': [['Line', IN, 'ELECTRICAL', 'under'], ['Ground', IN, 'EARTHING', 'under'], ...[1, 2, 3, 4, 5, 6, 7, 8].map((n) => ['Circuit#' + n, OUT, 'ELECTRICAL', 'top'])] },
      IfcProtectiveDevice: { '*': [['Line', IN, 'ELECTRICAL', 'top'], ['Load', OUT, 'ELECTRICAL', 'under']] },
      IfcLightFixture: { '*': [['Line', IN, 'ELECTRICAL', 'back']] },
    };
    const AIR = ['AIRCONDITIONING', 'VENTILATION', 'EXHAUST']; const WIRED = ['ELECTRICAL', 'EARTHING', 'DATA', 'TELEPHONE', 'CONTROL'];
    /** A port's PredefinedType by what comes through it. @param {{system: string}} use */
    const kindOf = (use) => (AIR.includes(use.system) ? 'DUCT' : WIRED.includes(use.system) ? 'CABLE' : 'PIPE');

    /**
     * The ports of a class and kind, none for one that IFC says nothing of here. @param {string} cls @param {string|null} [predefined]
     * @param {boolean} [ceiling] it hangs under a ceiling: what comes from behind comes from above
     * @returns {Array<{name: string, flow: string, system: string, face: string, kind: string}>}
     */
    function usesOf(cls, predefined, ceiling = false) {
      const by = USES[cls]; const list = by && (by[String(predefined || '').toUpperCase()] || by['*']); if (!list) return [];
      return list.map(([name, flow, system, face]) => ({ name, flow, system, face: ceiling && face === 'back' ? 'top' : face, kind: kindOf({ system }) }));
    }

    /**
     * The ports as create_port's args, spread apart on the faces of the element's box. @param {ReturnType<typeof usesOf>} uses
     * @param {{width: number, depth: number, height: number, back?: number, front?: number, round?: boolean, put?: (p: number[]) => number[]}} box `back`, `front`: where its back and
     *   front lie along y, from -depth/2 and depth/2 when not given, the back the larger for an element that faces -y; `put`: from the box to the element's own coordinates
     * @returns {any[]} without `element`; none when a port would lie farther from the origin than the core takes
     */
    function stepsOf(uses, box) {
      const back = box.back === undefined ? -box.depth / 2 : box.back; const front = box.front === undefined ? box.depth / 2 : box.front; const middle = (back + front) / 2;
      const placed = uses.map((u) => {
        const same = uses.filter((x) => x.face === u.face); const share = (same.indexOf(u) + 1) / (same.length + 1); const off = (share - 0.5) * box.width; const side = box.width / 2 * (u.face === 'left' ? -1 : 1);
        // On a round body only the middle of a side lies on it: they are spread in height there.
        const at = u.face === 'back' ? (box.round ? [0, back, box.height * share] : [off, back, box.height / 2]) : u.face === 'under' ? [off, middle, 0] : u.face === 'top' ? [off, middle, box.height] : [side, box.round ? middle : back + (front - back) * share, box.round ? box.height * share : box.height / 2];
        return { name: u.name, flow_direction: u.flow, predefined_type: u.kind, system_type: u.system || null, object_type: null, at: (box.put ? box.put(at) : at).map(tidy) };
      });
      return placed.some((p) => p.at.some((/** @type {number} */ v) => Math.abs(v) > FAR)) ? [] : placed;
    }

    /** The ports of a create_element step's element by its class and kind, as create_port's args. @param {any} args @param {{ceiling?: boolean, flip?: boolean}} [o] flip: it faces -y */
    function forElement(args, o = {}) {
      const s = args.shape; const round = !!s && s.profile === 'circle'; if (!s || s.path || s.along === 'x' || !(round || s.profile === 'rectangle')) return [];
      const width = round ? 2 * s.radius : s.x; const depth = round ? width : s.y; const turn = o.flip ? -1 : 1;
      return stepsOf(usesOf(args.ifc_class, args.predefined_type, o.ceiling), { width, depth, height: s.depth, round, back: -turn * depth / 2, front: turn * depth / 2 });
    }

    /** The way out of an element at one of its ports, in its own coordinates, or null. @param {string} cls @param {string} predefined @param {string} name @param {number[]} at */
    function wayOf(cls, predefined, name, at) {
      const by = USES[cls] || {}; const use = (by[predefined] || by['*'] || Object.values(by).flat()).find((u) => u[0] === name); if (!use) return null;
      const face = use[3];
      if (face === 'under') return [0, 0, -1];
      if (face === 'top' || (cls === 'IfcLightFixture' && !at[1])) return [0, 0, 1];
      return face === 'back' ? [0, Math.sign(at[1]) || -1, 0] : [Math.sign(at[0]) || 1, 0, 0];
    }

    /**
     * The ports that a change set's steps give its elements, where the later steps leave them, for a run to start at before the core has
     * made them; segments and fittings are left to who drew them. @param {any[]} ops
     * @param {Array<{ref: string, predefined?: string|null}>} [types] the file's own types
     * @returns {Array<{id: string, storey: string|null, at: number[], dir: number[]|null, flow: string, system: string, kind: string, cls: string, predefined: string}>} in the storey's plane, z over the storey
     */
    function waiting(ops, types = []) {
      const frames = new Map(); const kinds = new Map(types.map((x) => [String(x.ref), x.predefined || ''])); const ports = /** @type {any[]} */ ([]);
      const each = (/** @type {any[]} */ ids, /** @type {(f: any) => any} */ fn) => { for (const id of ids || []) { const f = frames.get(String(id)); if (f) frames.set(String(id), fn(f)); } };
      const turned = (/** @type {number[]} */ p, /** @type {number} */ deg) => { const c = Math.cos(deg * RAD); const s = Math.sin(deg * RAD); return [p[0] * c - p[1] * s, p[0] * s + p[1] * c]; };
      for (const op of many.each(ops)) {
        if (!op) continue;
        if (op.tool === 'create_element' && op.ref && !/(Segment|Fitting)$/.test(String(op.ifc_class)) && !(op.shape && (op.shape.path || op.shape.along === 'x'))) {
          const at = Array.isArray(op.at) ? op.at : [0, 0]; const kind = op.predefined_type || (op.type && kinds.get(String(op.type))) || '';
          frames.set(String(op.ref), { at, z: Number(op.z) || 0, turn: Number(op.rotation) || 0, storey: op.storey || null, cls: op.ifc_class, predefined: kind });
        } else if (op.tool === 'define_type_from_element' && op.ref && frames.has(String(op.id))) kinds.set(String(op.ref), frames.get(String(op.id)).predefined);
        else if (op.tool === 'transform_elements') each(op.ids, (f) => Object.assign({}, f, { at: [f.at[0] + (Number(op.dx) || 0), f.at[1] + (Number(op.dy) || 0)], z: f.z + (Number(op.dz) || 0) }));
        else if (op.tool === 'rotate_elements' && Array.isArray(op.about)) each(op.ids, (f) => { const q = turned([f.at[0] - op.about[0], f.at[1] - op.about[1]], Number(op.angle) || 0); return Object.assign({}, f, { at: [op.about[0] + q[0], op.about[1] + q[1]], turn: f.turn + (Number(op.angle) || 0) }); });
        else if (op.tool === 'delete_elements') for (const id of op.ids || []) frames.delete(String(id));
        // Mirrored or on another storey: where its ports are then is the core's to say.
        else if (op.tool === 'mirror_elements' || (op.tool === 'assign' && op.storey)) for (const id of op.ids || []) frames.delete(String(id));
        else if (op.tool === 'create_port' && op.ref && Array.isArray(op.at)) ports.push(op);
      }
      return ports.flatMap((p) => {
        const f = frames.get(String(p.element)); if (!f) return [];
        const q = turned(p.at, f.turn); const way = wayOf(f.cls, f.predefined, p.name, p.at); const out = way ? turned(way, f.turn) : null;
        return [{ id: String(p.ref), storey: f.storey, at: [f.at[0] + q[0], f.at[1] + q[1], f.z + p.at[2]].map(tidy), dir: way && out ? [out[0], out[1], way[2]].map(tidy) : null, flow: p.flow_direction || '', system: p.system_type || '', kind: p.predefined_type || '', cls: f.cls, predefined: f.predefined }];
      });
    }

    /**
     * The size a pipe from a port of a terminal is begun with, metres, for the one who draws to change; null where nothing is usual.
     * @param {string} system @param {boolean} toilet
     */
    const startSize = (system, toilet) => (['DRAINAGE', 'WASTEWATER', 'SEWAGE'].includes(system) ? (toilet ? 0.11 : 0.05) : /^DOMESTIC/.test(system) ? 0.015 : null);
    return { USES, usesOf, stepsOf, forElement, wayOf, waiting, startSize };
  });
})();
