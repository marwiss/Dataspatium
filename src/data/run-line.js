// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The line a pipe, a duct or a cable follows (P-753), from how its body is made (data/ifc-shape): its straight stretches in the model's
 * coordinates, each with how many metres of the run lie before it, bends measured along their arc, so that a click on it says where the
 * core's split_segment cuts. Null for a body made in another way, whose distance the person types. Pure.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/run-line', [], () => {
    const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const len = (v) => Math.hypot(v[0], v[1], v[2]);
    /**
     * Distribution elements (IfcDistributionElement and its subtypes in IFC2X3, IFC4 and IFC 4.3, as analysis/climate's SERVICES has
     * them without transport elements): they carry ports and are a distribution system's members.
     */
    const DISTRIBUTION = new Set(['IfcDistributionElement', 'IfcDistributionControlElement', 'IfcDistributionFlowElement', 'IfcDistributionChamberElement',
      'IfcEnergyConversionDevice', 'IfcFlowController', 'IfcFlowFitting', 'IfcFlowMovingDevice', 'IfcFlowSegment', 'IfcFlowStorageDevice',
      'IfcFlowTerminal', 'IfcFlowTreatmentDevice', 'IfcActuator', 'IfcAlarm', 'IfcController', 'IfcFlowInstrument', 'IfcProtectiveDeviceTrippingUnit',
      'IfcSensor', 'IfcUnitaryControlElement', 'IfcAirToAirHeatRecovery', 'IfcBoiler', 'IfcBurner', 'IfcChiller', 'IfcCoil', 'IfcCondenser',
      'IfcCooledBeam', 'IfcCoolingTower', 'IfcElectricGenerator', 'IfcElectricMotor', 'IfcEngine', 'IfcEvaporativeCooler', 'IfcEvaporator',
      'IfcHeatExchanger', 'IfcHumidifier', 'IfcMotorConnection', 'IfcTransformer', 'IfcTubeBundle', 'IfcUnitaryEquipment', 'IfcAirTerminalBox',
      'IfcDamper', 'IfcElectricDistributionBoard', 'IfcDistributionBoard', 'IfcElectricTimeControl', 'IfcFlowMeter', 'IfcProtectiveDevice',
      'IfcSwitchingDevice', 'IfcValve', 'IfcCableCarrierFitting', 'IfcCableFitting', 'IfcDuctFitting', 'IfcJunctionBox', 'IfcPipeFitting',
      'IfcCompressor', 'IfcFan', 'IfcPump', 'IfcCableCarrierSegment', 'IfcCableSegment', 'IfcDuctSegment', 'IfcPipeSegment', 'IfcConveyorSegment',
      'IfcElectricFlowStorageDevice', 'IfcTank', 'IfcAirTerminal', 'IfcAudioVisualAppliance', 'IfcCommunicationsAppliance', 'IfcElectricAppliance',
      'IfcFireSuppressionTerminal', 'IfcLamp', 'IfcLightFixture', 'IfcMedicalDevice', 'IfcOutlet', 'IfcSanitaryTerminal', 'IfcSpaceHeater',
      'IfcStackTerminal', 'IfcWasteTerminal', 'IfcLiquidTerminal', 'IfcMobileTelecommunicationsAppliance', 'IfcSignal', 'IfcDuctSilencer',
      'IfcFilter', 'IfcInterceptor', 'IfcElectricFlowTreatmentDevice']);
    const FLOWS = new Set(Array.from(DISTRIBUTION, (c) => c.toUpperCase()));
    /** Whether a class, as the file or IFC writes it, is one that ports connect to others. @param {any} cls */
    const isFlow = (cls) => FLOWS.has(String(cls || '').toUpperCase());
    /** A point or a way given along the axes of a frame. @param {any} f {o, x, y, z} @param {number[]} p @param {boolean} [way] */
    const of = (f, p, way) => [0, 1, 2].map((k) => (way ? 0 : f.o[k]) + f.x[k] * p[0] + f.y[k] * p[1] + f.z[k] * p[2]);

    /**
     * @param {any} facts data/ifc-shape's of the element
     * @returns {{length: number, stretches: Array<{a: number[], b: number[], from: number, to: number}>, side?: number[]}|null} side: the profile's x across the first stretch
     */
    function lineOf(facts) {
      if (!facts || !facts.placement || !Array.isArray(facts.items) || !facts.items.length) return null;
      const stretches = []; let done = 0; let side = /** @type {number[]|null} */ (null); let end = /** @type {number[]|null} */ (null); let turn = 0;
      for (const it of facts.items) {
        if (it.kind === 'revolved' && !turn && it.angle > 0 && it.angle < 180) { turn = it.angle * Math.PI / 180; if (!end) end = facts.placement.o.slice(); continue; }
        if (it.kind !== 'extrusion' || !it.frame || !(it.depth > 0)) return null;
        const a = of(facts.placement, it.frame.o); const way = of(facts.placement, of(it.frame, it.dir, true), true);
        if (!side && it.frame.x) side = of(facts.placement, it.frame.x, true);
        if (end) {
          // From one stretch to the next: round a bend of the angle turned, whose chord is what lies between them, or straight on.
          const chord = len(sub(a, end));
          if (!turn && chord > 0.001) return null;
          done += turn ? chord * (turn / 2) / Math.sin(turn / 2) : 0;
        }
        const b = [0, 1, 2].map((k) => a[k] + way[k] * it.depth);
        stretches.push({ a, b, from: done, to: done + it.depth });
        done += it.depth; end = b; turn = 0;
      }
      return stretches.length && !turn ? Object.assign({ length: done, stretches }, side ? { side } : {}) : null;
    }
    /**
     * Where a look through the model passes a run nearest, in metres from the run's start; null when it looks along it.
     * @param {any} line lineOf's @param {{origin: number[], direction: number[]}} ray @param {number} [step] rounded to this
     * @returns {number|null}
     */
    function along(line, ray, step = 0) {
      let best = Infinity; let at = null;
      const d = ray.direction; const dd = dot(d, d);
      for (const x of line.stretches) {
        const u = sub(x.b, x.a); const l = len(u); const e = u.map((v) => v / l); const w = sub(x.a, ray.origin);
        const de = dot(d, e); const den = dd - de * de;
        if (den < 1e-9 * dd) continue;
        const k = Math.min(l, Math.max(0, (de * dot(w, d) - dd * dot(w, e)) / den));
        const p = x.a.map((v, i) => v + e[i] * k); const q = sub(p, ray.origin); const s = dot(q, d) / dd;
        const far = len(sub(q, d.map((v) => v * s)));
        if (far < best - 1e-9) { best = far; at = x.from + (step > 0 ? Math.min(l, Math.max(0, Math.round((x.from + k) / step) * step - x.from)) : k); }
      }
      return at === null ? null : Math.round(at * 1e6) / 1e6;
    }
    return { DISTRIBUTION, isFlow, lineOf, along };
  });
})();
