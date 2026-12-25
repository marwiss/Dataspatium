// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What may lie under what in an IFC model's spatial structure, per schema (PLAN 27, F621 a): which classes an IfcProject, a site,
 * a building, a storey, a space and IFC 4.3's facilities aggregate (IfcRelAggregates), contain (IfcRelContainedInSpatialStructure)
 * and reference (IfcRelReferencedInSpatialStructure) in IFC2X3 TC1, IFC4 ADD2 TC1 and IFC4X3 ADD2, for Struktur's snabbmeny *Ny …*.
 *
 * Source: the review of the IFC standards (PLAN 27 a; the planning notes' strukturerna.md, sections 1 and 2, and its table of 541
 * rules, structure-rules.json, the structures spatial-decomposition, spatial-containment and spatial-reference): the schemas'
 * EXPRESS (E), the documentation's concept templates and texts (D) and buildingSMART's validation rules in ifc-gherkin-rules, SPS001,
 * SPS002 and SPS007 (P). Only the rules between named classes are kept; EXPRESS's generic ones (any IfcObjectDefinition under any)
 * and the rules of the other structures (nesting, types, processes) are left to that table, but for the wholes of element
 * composition with their parts (section 3) and the members of zones and systems (section 6, IfcRelAssignsToGroup, `assigns`),
 * which Ny … offers too (PLAN 27 c). Pure: no DOM.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/ifc-structure-rules', [], () => {
    /** The schemas the rules know, as data/ifc-step reads FILE_SCHEMA (IFC4X3_ADD2 and the like read as IFC4X3). */
    const SCHEMAS = ['IFC2X3', 'IFC4', 'IFC4X3'];
    const FACILITIES = ['IfcFacility', 'IfcBridge', 'IfcRoad', 'IfcRailway', 'IfcMarineFacility'];
    const PARTS = ['IfcFacilityPartCommon', 'IfcBridgePart', 'IfcRoadPart', 'IfcRailwayPart', 'IfcMarinePart'];
    /**
     * The concrete classes a rule's `@structure` (IfcSpatialStructureElement) and `@spatial` (IfcSpatialElement, in IFC2X3 the
     * spatial structure elements, which are all it has) stand for, per schema.
     */
    const STRUCTURE = { IFC2X3: ['IfcSite', 'IfcBuilding', 'IfcBuildingStorey', 'IfcSpace'], IFC4: ['IfcSite', 'IfcBuilding', 'IfcBuildingStorey', 'IfcSpace'],
      IFC4X3: ['IfcSite', 'IfcBuilding', 'IfcBuildingStorey', 'IfcSpace'].concat(FACILITIES, PARTS) };
    const SPATIAL = { IFC2X3: STRUCTURE.IFC2X3, IFC4: STRUCTURE.IFC4.concat(['IfcSpatialZone', 'IfcExternalSpatialElement']),
      IFC4X3: STRUCTURE.IFC4X3.concat(['IfcSpatialZone', 'IfcExternalSpatialElement']) };
    const ALL = '2X3 4 4X3';
    /**
     * The rules: [parents, relationship, children, schemas, sources], the classes and schemas separated by spaces (2X3, 4 and 4X3
     * for IFC2X3, IFC4 and IFC4X3), the sources E, D and P as above.
     * @type {Array<[string, 'aggregates'|'contains'|'references'|'assigns', string, string, string]>}
     */
    const RULES = [
      // Spatial decomposition (strukturerna.md 1; WR41 asks one parent, IfcProject or a spatial structure element, in every schema).
      ['IfcProject', 'aggregates', 'IfcSite IfcBuilding', ALL, 'D P'],
      ['IfcProject', 'aggregates', 'IfcSpatialZone', '4 4X3', 'D'],
      ['IfcProject', 'aggregates', 'IfcExternalSpatialElement IfcSpace', '4', 'P'],
      ['IfcProject', 'aggregates', FACILITIES.join(' ') + ' IfcExternalSpatialElement IfcSpace IfcAlignment', '4X3', 'D P'],
      ['IfcSite', 'aggregates', 'IfcSite IfcBuilding IfcSpace', ALL, 'D'],
      ['IfcSite', 'aggregates', 'IfcExternalSpatialElement', '4 4X3', 'D'],
      ['IfcSite', 'aggregates', FACILITIES.join(' '), '4X3', 'D'],
      ['IfcBuilding', 'aggregates', 'IfcBuilding IfcBuildingStorey', ALL, 'D'],
      ['IfcBuilding', 'aggregates', 'IfcSpace', '4X3', 'D'],
      ['IfcBuildingStorey', 'aggregates', 'IfcBuildingStorey IfcSpace', ALL, 'D'],
      ['IfcSpace', 'aggregates', 'IfcSpace', ALL, 'D'],
      ['IfcFacility', 'aggregates', 'IfcFacility IfcFacilityPartCommon IfcSpace', '4X3', 'D'],
      ['IfcBridge', 'aggregates', 'IfcBridge IfcBridgePart IfcSpace', '4X3', 'D'],
      ['IfcRoad', 'aggregates', 'IfcRoad IfcRoadPart IfcSpace', '4X3', 'D'],
      ['IfcRailway', 'aggregates', 'IfcRailway IfcRailwayPart IfcSpace', '4X3', 'D'],
      ['IfcMarineFacility', 'aggregates', 'IfcMarineFacility IfcMarinePart IfcSpace', '4X3', 'D'],
      [PARTS.join(' '), 'aggregates', 'IfcSpace', '4X3', 'D'],
      // A part under a part of its own class only in the validation's table (SPS002); a facility in a part only in IfcFacilityPart's text.
      ...PARTS.map((p) => /** @type {[string, 'aggregates', string, string, string]} */ ([p, 'aggregates', p, '4X3', 'P'])),
      [PARTS.join(' '), 'aggregates', 'IfcFacility', '4X3', 'D'],
      ['IfcExternalSpatialElement', 'aggregates', 'IfcExternalSpatialElement', '4X3', 'D'],
      ['IfcSpatialZone', 'aggregates', 'IfcSpatialZone', '4X3', 'D'],
      // Spatial containment (strukturerna.md 2): a grid in any spatial structure element, never in the IfcProject (SPS007).
      ['IfcSite IfcBuilding IfcBuildingStorey IfcSpace', 'contains', 'IfcElement IfcAnnotation IfcGrid', '2X3 4', 'D'],
      ['@spatial', 'contains', 'IfcElement IfcAnnotation IfcGrid', '4X3', 'D'],
      ['@structure', 'contains', 'IfcGrid IfcAnnotation', ALL, 'P'],
      ['@spatial', 'contains', 'IfcElement', ALL, 'P'],
      ['IfcSpatialZone', 'contains', 'IfcElement', '4X3', 'D'],
      // Spatial reference: a product, a grid among them, belongs to more levels than the one that contains it.
      ['@structure', 'references', 'IfcProduct', '2X3', 'E'],
      ['@spatial', 'references', 'IfcProduct', '4 4X3', 'E'],
      ['IfcSpatialZone', 'references', 'IfcElement IfcSpace', '4 4X3', 'D'],
      ['@spatial', 'references', 'IfcAlignment IfcSystem IfcBuiltSystem IfcDistributionSystem IfcZone', '4X3', 'D'],
      // Element composition (strukturerna.md 3): the wholes the documentation names and their parts; IfcElement stands for any element.
      ['IfcElementAssembly', 'aggregates', 'IfcElement', ALL, 'D'],
      ['IfcStair', 'aggregates', 'IfcStairFlight IfcSlab IfcRailing', ALL, 'D P'],
      ['IfcRamp', 'aggregates', 'IfcRampFlight IfcSlab IfcRailing', ALL, 'D'],
      ['IfcRoof', 'aggregates', 'IfcSlab', ALL, 'D'],
      ['IfcCurtainWall', 'aggregates', 'IfcMember IfcPlate', ALL, 'D'],
      ['IfcSlab', 'aggregates', 'IfcBeam IfcBuildingElementPart IfcCovering IfcPlate', '4X3', 'D'],
      ['IfcSlabElementedCase', 'aggregates', 'IfcBeam IfcBuildingElementPart IfcCovering IfcPlate', '4', 'D'],
      ['IfcWall', 'aggregates', 'IfcBuildingElementPart IfcElementAssembly IfcMechanicalFastener IfcMember', '4X3', 'D'],
      ['IfcWallElementedCase', 'aggregates', 'IfcBuildingElementPart IfcElementAssembly IfcMechanicalFastener IfcMember', '4', 'D'],
      // Groups, systems and zones (strukturerna.md 6, IfcRelAssignsToGroup): a zone's spaces and zones, a system's elements.
      ['IfcZone', 'assigns', 'IfcZone IfcSpace', ALL, 'E'],
      ['IfcZone', 'assigns', 'IfcSpatialZone', '4 4X3', 'E'],
      ['IfcSystem', 'assigns', 'IfcElement', ALL, 'D'],
      ['IfcDistributionSystem IfcDistributionCircuit', 'assigns', 'IfcDistributionElement', '4 4X3', 'D'],
      ['IfcDistributionSystem', 'aggregates', 'IfcDistributionSystem IfcDistributionCircuit', '4 4X3', 'D'],
      ['IfcBuildingSystem', 'assigns', 'IfcElement', '4 4X3', 'D'],
      ['IfcBuiltSystem', 'assigns', 'IfcElement', '4X3', 'D'],
    ];
    /** At most one of a class under a parent: [parent, child, schemas] (SPS001, IFC2X3's Coordination View: one site in the project). */
    const AT_MOST_ONE = [['IfcProject', 'IfcSite', '2X3']];

    /**
     * The schema the rules go by for a model's FILE_SCHEMA (IFC4X3_ADD2 reads as IFC4X3, IFC4 ADD2 as IFC4), null for one they do
     * not know. @param {string|null|undefined} text @returns {'IFC2X3'|'IFC4'|'IFC4X3'|null}
     */
    function schemaOf(text) {
      const s = String(text || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (/^IFC4X3/.test(s)) return 'IFC4X3';
      if (/^IFC2X3/.test(s)) return 'IFC2X3';
      if (/^IFC4/.test(s)) return 'IFC4';
      return null;
    }
    const inSchema = (list, schema) => list.split(' ').some((x) => 'IFC' + x === schema);
    /** A rule's parents as classes of the schema. @param {string} list @param {string} schema */
    const parentsOf = (list, schema) => list.split(' ').flatMap((x) => (x === '@structure' ? STRUCTURE[schema] : x === '@spatial' ? SPATIAL[schema] : [x]));

    /**
     * What may lie under a class in a schema: each class with its relationship and the sources that say so, and `one` where at most
     * one may; in the rules' order, each class and relationship once. An unknown schema or class gives none.
     * @param {string} schema IFC2X3, IFC4 or IFC4X3 (schemaOf) @param {string} parent an IFC class, such as IfcBuilding
     * @returns {Array<{cls: string, relationship: 'aggregates'|'contains'|'references'|'assigns', sources: string[], one?: boolean}>}
     */
    function childrenOf(schema, parent) {
      const out = [];
      if (!SCHEMAS.includes(schema)) return out;
      for (const [parents, relationship, children, schemas, sources] of RULES) {
        if (!inSchema(schemas, schema) || !parentsOf(parents, schema).includes(parent)) continue;
        for (const cls of children.split(' ')) {
          let found = out.find((x) => x.cls === cls && x.relationship === relationship);
          if (!found) { found = { cls, relationship, sources: [] }; out.push(found); }
          for (const src of sources.split(' ')) if (!found.sources.includes(src)) found.sources.push(src);
        }
      }
      for (const x of out) if (AT_MOST_ONE.some(([p, c, s]) => p === parent && c === x.cls && x.relationship === 'aggregates' && inSchema(s, schema))) x.one = true;
      return out;
    }

    /**
     * Whether a class may lie under another in a schema, by the relationship given or by any; the child is named as the rules name
     * it (IfcSite, IfcGrid, IfcElement …), not by a subclass of it.
     * @param {string} schema @param {string} parent @param {string} child @param {string} [relationship]
     */
    function allows(schema, parent, child, relationship) {
      return childrenOf(schema, parent).some((x) => x.cls === child && (!relationship || x.relationship === relationship));
    }

    return { SCHEMAS, RULES, schemaOf, childrenOf, allows };
  });
})();
