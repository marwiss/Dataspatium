// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Sorting clashes so that a long list can be worked (UL-124, the study of bim-skills, proposal 2): each element's discipline from its
 * IFC class (a pipe by the words of its name, a wall or slab by its model's name), the disciplines' rank where the lower one moves,
 * the severity from the depth, a beam or column against another discipline for the structural engineer to review, and each clash
 * grouped under the element that has the most of them. A whole told for its parts, a roof of slabs, a stair or an assembly, has the
 * discipline of the parts that were hit, the highest in rank of them; a wall, a slab, a door or a window has its own. The rules are written here from the study's text; no code is taken over.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/clash-triage', [], () => {
    /** The disciplines in rank order: when two clash, the one of lower rank is the one to move. */
    const RANK = { str: 100, arc: 80, drn: 70, hvac: 60, plu: 50, mep: 45, fp: 40, ele: 30, other: 10 };
    const DISCIPLINES = Object.keys(RANK);
    const SEVERITIES = ['critical', 'major', 'minor'];
    /** Depths in metres from which a hard clash is critical or major; a clearance is always minor unless the structure is in it. */
    const CRITICAL = 0.1; const MAJOR = 0.025;
    // What stands in a service space is in the way of the work and not of the building, so it is never critical (P-1604).
    const STRUCTURE = new Set(['IfcBeam', 'IfcColumn', 'IfcFooting', 'IfcPile', 'IfcMember', 'IfcTendon', 'IfcReinforcingBar', 'IfcReinforcingMesh']);
    const SHARED = new Set(['IfcWall', 'IfcWallStandardCase', 'IfcSlab', 'IfcSlabStandardCase', 'IfcPlate']);
    const ARCHITECTURE = new Set(['IfcDoor', 'IfcWindow', 'IfcRoof', 'IfcStair', 'IfcStairFlight', 'IfcRamp', 'IfcRampFlight', 'IfcRailing',
      'IfcCovering', 'IfcCurtainWall', 'IfcFurnishingElement', 'IfcFurniture', 'IfcSystemFurnitureElement', 'IfcSpace', 'IfcChimney', 'IfcShadingDevice']);
    const HVAC = new Set(['IfcDuctSegment', 'IfcDuctFitting', 'IfcDuctSilencer', 'IfcAirTerminal', 'IfcAirTerminalBox', 'IfcDamper', 'IfcFan',
      'IfcAirToAirHeatRecovery', 'IfcUnitaryEquipment', 'IfcCoil', 'IfcFilter', 'IfcHumidifier', 'IfcChiller', 'IfcCoolingTower']);
    const PIPES = new Set(['IfcPipeSegment', 'IfcPipeFitting', 'IfcValve', 'IfcPump', 'IfcTank', 'IfcSanitaryTerminal', 'IfcWasteTerminal',
      'IfcInterceptor', 'IfcBoiler', 'IfcSpaceHeater', 'IfcFlowMeter', 'IfcStackTerminal']);
    const ELECTRICAL = new Set(['IfcCableCarrierSegment', 'IfcCableCarrierFitting', 'IfcCableSegment', 'IfcCableFitting', 'IfcLightFixture',
      'IfcLamp', 'IfcElectricAppliance', 'IfcOutlet', 'IfcSwitchingDevice', 'IfcElectricDistributionBoard', 'IfcJunctionBox',
      'IfcProtectiveDevice', 'IfcTransformer', 'IfcCommunicationsAppliance', 'IfcAudioVisualAppliance', 'IfcSensor', 'IfcAlarm']);
    const FIRE = new Set(['IfcFireSuppressionTerminal']);
    /** Words in a pipe's or a proxy's name, Swedish and English. */
    const DRAIN = /drain|sewer|waste|soil|avlopp|spillvatten|dagvatten|dränering/i;
    const SPRINKLER = /sprinkl|fire|brand/i;
    const DUCT = /duct|kanal|ventilation|\bluft/i;
    /** A token of a model's name between separators (`PRJ-STR-01`, `K-modell`), or a word in it (`Hus A konstruktion`). */
    const token = (words, longer) => new RegExp(`(^|[-_ .])(${words})([-_ .]|$)|${longer}`, 'i');
    const MODEL_STR = token('str|kon|k', 'konstruktion|structur|bärande|stomme');
    const MODEL_ARC = token('arc|ark|a', 'arkitekt|architect');
    const MODEL_MEP = [[token('hvac|v|vent', 'ventilation'), 'hvac'], [token('vs|plu|plumb', 'sanitet|vvs'), 'plu'],
      [token('el|ele|e', 'elektr|electric'), 'ele'], [token('sp|fp', 'sprinkl'), 'fp']];

    /** Wholes whose class says nothing of who draws what they are made of. */
    const MADE = new Set(['IfcRoof', 'IfcStair', 'IfcRamp']);
    /** What says whose an element is: the parts hit of such a whole (`hitParts`, analysis/clash), else itself. A whole that its class and name say nothing of has its parts before its model's name. @param {any} el @returns {any[]} */
    const speakers = (el) => (el && !el.covers && el.hitParts && el.hitParts.length && (MADE.has(el.typ) || ownOf(el) === 'other') ? el.hitParts : [el]);
    /** The discipline of a side of a clash. @param {any} el @param {string} [modelName] @returns {string} */
    const disciplineOf = (el, modelName) => speakers(el).map((x) => ownOf(x, modelName)).reduce((x, y) => (RANK[y] > RANK[x] ? y : x));
    /**
     * An element's own discipline. The insulation of a pipe or a duct (`covers`, analysis/clash-coverings) has that of what it covers.
     * @param {{typ?: string, namn?: string, covers?: {typ: string, namn: string}|null}} el @param {string} [modelName] @returns {string}
     */
    function ownOf(el, modelName) {
      if (el && el.covers) return ownOf({ typ: el.covers.typ, namn: el.covers.namn }, modelName);
      const typ = String((el && el.typ) || ''); const name = String((el && el.namn) || ''); const model = String(modelName || '').replace(/\.(ifc|ifczip|ifcxml)$/i, '');
      if (STRUCTURE.has(typ)) return 'str';
      if (SHARED.has(typ)) return MODEL_STR.test(model) ? 'str' : 'arc';
      if (ARCHITECTURE.has(typ)) return 'arc';
      if (HVAC.has(typ)) return 'hvac';
      if (FIRE.has(typ)) return 'fp';
      if (ELECTRICAL.has(typ)) return 'ele';
      if (PIPES.has(typ)) return SPRINKLER.test(name) ? 'fp' : DRAIN.test(name) ? 'drn' : 'plu';
      if (/^IfcFlow|^IfcDistribution|^IfcEnergyConversion/.test(typ)) return 'mep';
      // A proxy, or a class not listed: the words of its name, then its model's name.
      if (SPRINKLER.test(name)) return 'fp';
      if (DRAIN.test(name)) return 'drn';
      if (DUCT.test(name)) return 'hvac';
      if (MODEL_STR.test(model)) return 'str';
      for (const [re, d] of MODEL_MEP) if (re.test(model)) return /** @type {string} */ (d);
      if (MODEL_ARC.test(model)) return 'arc';
      return 'other';
    }

    /**
     * The severity of one clash: from the depth (≥ 0.10 m critical, ≥ 0.025 m major, else minor), a clearance minor, and a beam or
     * column against another discipline at least major and for the structural engineer to review.
     * @param {any} c a clash @param {string} da @param {string} db the sides' disciplines
     * @returns {{severity: string, review: boolean}}
     */
    function severityOf(c, da, db) {
      const depth = Number(c && c.depth) || 0;
      let severity = c && c.kind === 'clearance' ? 'minor' : depth >= CRITICAL && c.kind !== 'space' ? 'critical' : depth >= MAJOR ? 'major' : 'minor';
      const structural = (el) => speakers(el).some((x) => STRUCTURE.has(String((x && x.typ) || '')));
      const review = da !== db && ((structural(c.a) && db !== 'str') || (structural(c.b) && da !== 'str'));
      if (review && severity === 'minor') severity = 'major';
      return { severity, review };
    }

    /**
     * Each clash sorted: both disciplines, which side moves (the lower rank; B when equal, as the set checked against), the severity,
     * the review flag, and its group, the element of the two with the most clashes in the result.
     * @param {any} result a clash result @param {{names?: Record<string, string>}} [options] the models' names by dataset id
     * @returns {Array<{a: string, b: string, moves: 'a'|'b', severity: string, review: boolean, group: string, groupLabel: string, head: 'a'|'b'}>}
     */
    function triage(result, options = {}) {
      const clashes = (result && result.clashes) || [];
      const counts = new Map();
      for (const c of clashes) count(counts, c);
      return clashes.map(sorter(counts, options.names));
    }
    /** An element's own key: its file and its GlobalId, since two files may hold the same. */
    const elementKey = (x) => `${x.datasetId || ''}#${x.guid || x.id}`;
    /** Counts a clash's two elements. @param {Map<string, number>} counts @param {any} c */
    function count(counts, c) { for (const x of [c.a, c.b]) { const k = elementKey(x); counts.set(k, (counts.get(k) || 0) + 1); } }
    /** Sorts one clash, once every element's clashes are counted. @param {Map<string, number>} counts @param {Record<string, string>} [given] names */
    function sorter(counts, given) {
      const names = given || {};
      return (c) => {
        const a = disciplineOf(c.a, names[c.a.datasetId]); const b = disciplineOf(c.b, names[c.b.datasetId]);
        const { severity, review } = severityOf(c, a, b);
        const moves = RANK[a] < RANK[b] ? 'a' : 'b';
        /** @type {'a'|'b'} */ const head = (counts.get(elementKey(c.b)) || 0) > (counts.get(elementKey(c.a)) || 0) ? 'b' : 'a';
        const first = c[head];
        return { a, b, moves, severity, review, group: elementKey(first), groupLabel: [first.typ, first.namn].filter(Boolean).join(' ') || `#${first.id}`, head };
      };
    }
    /** How many of a long list are worked at a time, so that the page stays free (never more than 50 ms). */
    const SLICE = 1000;
    /** A list mapped a slice at a time. @template T, R @param {T[]} list @param {(x: T, i: number) => R} fn @returns {Promise<R[]>} */
    async function inSlices(list, fn) {
      const out = [];
      for (let i = 0; i < list.length; i++) {
        if (i && i % SLICE === 0) await new Promise((resolve) => setTimeout(resolve, 0));
        out.push(fn(list[i], i));
      }
      return out;
    }
    /** `triage` a slice at a time, for a long result. @param {any[]} clashes @param {{names?: Record<string, string>}} [options] @returns {Promise<any[]>} */
    async function triageInSlices(clashes, options = {}) {
      const counts = new Map();
      await inSlices(clashes, (c) => count(counts, c));
      return inSlices(clashes, sorter(counts, options.names));
    }

    /**
     * The clashes' order for working them: critical first, then by depth, deepest first (a clearance by its distance, nearest first).
     * @param {any[]} clashes @param {any[]} sorted triage's answer for the same list @returns {number[]} the indices in that order
     */
    function order(clashes, sorted) {
      const idx = clashes.map((_c, i) => i);
      const weight = (i) => SEVERITIES.indexOf(sorted[i].severity);
      return idx.sort((i, j) => weight(i) - weight(j) || (Number(clashes[j].depth) || 0) - (Number(clashes[i].depth) || 0)
        || (Number(clashes[i].distance) || 0) - (Number(clashes[j].distance) || 0) || i - j);
    }

    /** How many clashes of each severity. @param {any[]} sorted @returns {Record<string, number>} */
    function counts(sorted) {
      const out = Object.fromEntries(SEVERITIES.map((s) => [s, 0]));
      for (const x of sorted) out[x.severity]++;
      return out;
    }

    /** The IFC classes of each group, for the coordination matrix (analysis/clash-matrix). */
    const CLASSES = { str: [...STRUCTURE], shared: [...SHARED], arc: [...ARCHITECTURE], hvac: [...HVAC], pipes: [...PIPES, ...FIRE], ele: [...ELECTRICAL] };

    return { RANK, DISCIPLINES, SEVERITIES, CRITICAL, MAJOR, CLASSES, disciplineOf, severityOf, triage, triageInSlices, inSlices, elementKey, order, counts };
  });
})();
