// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The risk assessment behind a control plan (KPL-2): per property requirement of PBL 8 kap. 4 § (1–11) the question of Boverket's
 * checklist for building inspectors (in the app's words, `controlplan.risk.q.<n>`), the model's elements that bear on it, found in the
 * model's own tables (IFC class, LoadBearing, IsExternal, FireRating, AcousticRating, the names of spaces), and the critical moments
 * the app suggests for them: templates of common moments per building part, each with its method, documentation and stage, which the
 * person may change before they become control points. What the person decides per requirement (critical or not, and why) is kept
 * with the plan (data/control-plan `setRisk`), so that the plan can be checked against it: Boverket's checklist asks for a documented
 * risk assessment, and a requirement judged critical needs a control point. Nothing here touches the DOM or the network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/control-risk', ['data/datasets'], (datasets) => {
    const q = (s) => "'" + String(s).replace(/'/g, "''") + "'";
    /** A property's value is true in IFC's words. */
    const TRUE = "(lower(p.varde) in ('true', '.t.', 'ja', 'yes', '1'))";
    /**
     * The groups of elements per requirement: a name, an SQL condition on the model's table `data` (with `_properties p` for the
     * properties), and the moments suggested for them.
     */
    const GROUPS = [
      { n: 1, key: 'bearing', where: `typ in ('IfcBeam', 'IfcColumn', 'IfcFooting', 'IfcPile', 'IfcSlab', 'IfcMember') or id in (select p.id from _properties p where p.namn = 'LoadBearing' and ${TRUE})`,
        moments: [{ key: 'reinforcement', method: 'visual', documentation: 'self', stage: 'castBefore' }, { key: 'concrete', method: 'test', documentation: 'certificate', stage: 'casting' }, { key: 'joints', method: 'visual', documentation: 'photo', stage: 'frame' }] },
      { n: 2, key: 'fire', where: `id in (select p.id from _properties p where p.namn = 'FireRating' and coalesce(p.varde, '') <> '') or typ in ('IfcDoor') and id in (select p.id from _properties p where p.namn = 'FireExit' and ${TRUE})`,
        moments: [{ key: 'firestop', method: 'visual', documentation: 'photo', stage: 'beforeClosing' }, { key: 'firedoor', method: 'inspection', documentation: 'protocol', stage: 'final' }] },
      { n: 3, key: 'wet', where: `typ = 'IfcSpace' and (lower(coalesce(namn, '')) like '%bad%' or lower(coalesce(namn, '')) like '%wc%' or lower(coalesce(namn, '')) like '%dusch%' or lower(coalesce(namn, '')) like '%tvätt%' or lower(coalesce(namn, '')) like '%våtrum%' or lower(coalesce(namn, '')) like '%bath%') or typ in ('IfcRoof')`,
        moments: [{ key: 'moisture', method: 'measure', documentation: 'measure', stage: 'beforeClosing' }, { key: 'membrane', method: 'visual', documentation: 'certificate', stage: 'beforeClosing' }] },
      { n: 4, key: 'safety', where: `typ in ('IfcStair', 'IfcStairFlight', 'IfcRailing', 'IfcRamp', 'IfcRampFlight')`,
        moments: [{ key: 'railing', method: 'measure', documentation: 'measure', stage: 'final' }] },
      { n: 5, key: 'noise', where: `id in (select p.id from _properties p where p.namn = 'AcousticRating' and coalesce(p.varde, '') <> '')`,
        moments: [{ key: 'sound', method: 'test', documentation: 'test', stage: 'final' }] },
      { n: 6, key: 'envelope', where: `typ in ('IfcWindow', 'IfcCurtainWall', 'IfcRoof') or id in (select p.id from _properties p where p.namn = 'IsExternal' and ${TRUE})`,
        moments: [{ key: 'airtight', method: 'pressure', documentation: 'protocol', stage: 'final' }, { key: 'insulation', method: 'visual', documentation: 'photo', stage: 'beforeClosing' }] },
      { n: 7, key: 'fitness', where: `typ = 'IfcSpace'`, moments: [] },
      { n: 8, key: 'access', where: `typ in ('IfcDoor', 'IfcRamp', 'IfcTransportElement')`,
        moments: [{ key: 'doorwidth', method: 'measure', documentation: 'measure', stage: 'final' }] },
      { n: 9, key: 'water', where: `typ in ('IfcSanitaryTerminal', 'IfcPipeSegment', 'IfcWasteTerminal', 'IfcFlowSegment')`,
        moments: [{ key: 'pressuretest', method: 'pressure', documentation: 'protocol', stage: 'beforeClosing' }, { key: 'waste', method: 'visual', documentation: 'self', stage: 'final' }] },
      { n: 10, key: 'broadband', where: `typ in ('IfcCableSegment', 'IfcCableCarrierSegment', 'IfcCommunicationsAppliance')`, moments: [] },
      { n: 11, key: 'mobility', where: `typ = 'IfcSpace' and (lower(coalesce(namn, '')) like '%cykel%' or lower(coalesce(namn, '')) like '%parkering%' or lower(coalesce(namn, '')) like '%bike%' or lower(coalesce(namn, '')) like '%parking%')`, moments: [] },
    ];
    const MAX_GUIDS = 500;

    /**
     * What the model holds per requirement: the elements found (count, types, GUIDs) and the moments suggested.
     * @param {string} modelId @returns {Promise<Array<{n: number, key: string, count: number, types: string[], guids: string[], moments: any[]}>>}
     */
    async function survey(modelId) {
      const engine = (await datasets.ensureOpen(modelId)).engine;
      const out = [];
      for (const g of GROUPS) {
        // A model without its property table (an older import) finds nothing in the groups that read it.
        let rows = [];
        try { const r = await engine.exec(`select guid, typ from data where (${g.where}) and guid is not null`); rows = r[0] ? r[0].values : []; } catch (err) { D.log('control-risk', g.key, err); }
        const types = Array.from(new Set(rows.map((r) => String(r[1])))).sort();
        out.push({ n: g.n, key: g.key, count: rows.length, types, guids: rows.slice(0, MAX_GUIDS).map((r) => String(r[0])), moments: g.moments.map((m) => Object.assign({ n: g.n, group: g.key }, m)) });
      }
      return out;
    }
    /** A suggested moment as the fields of a control point (data/control-plan `add`), in the app's words. @param {any} m @param {string[]} guids */
    function pointOf(m, guids) {
      return { title: D.t('controlplan.risk.m.' + m.key), properties: [m.n], method: m.method, documentation: m.documentation, stage: D.t('controlplan.risk.stage.' + m.stage), elements: guids };
    }

    return { GROUPS, survey, pointOf, q };
  });
})();
